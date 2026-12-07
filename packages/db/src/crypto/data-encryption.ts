/**
 * The D-30 encryption service (SDD §8.3): envelope encryption of special-category data.
 *
 * - Every tenant has its own AES-256-GCM **data key**, stored wrapped in `tenant_data_keys`
 *   (created on first use). Values are encrypted with it (`envelope.ts`); the ciphertext names the
 *   key version, so old values stay readable after a rotation.
 * - The data keys are wrapped by the **master key** of a `MasterKeyProvider` (environment variable
 *   today; swappable for a KMS/Vault transit key).
 * - Key rows are read and written through the adapter base (`base.run` with the tenant's ctx), so
 *   RLS applies and one tenant's key can never be loaded for another tenant.
 * - Unwrapped data keys live in a small in-process cache only; nothing is logged, and every error
 *   is an `EncryptionError` without key material or plaintext.
 *
 * Rotation hooks: `rotateDataKey` (new data key version, new writes use it) and
 * `rewrapDataKeys` (after the master key changed: move the data keys to the current master key).
 * Re-encrypting existing values under a newer data key is a job of the owning repository; the
 * runbook is `docs/runbooks/encryption-key-rotation.md`.
 */
import { ANONYMOUS_ACTOR } from "@churchy/contracts";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import type { DbAdapterBase, PayloadEncryptor } from "../adapter/base";
import { tenantDataKeys } from "../schema";
import {
  EncryptionError,
  ciphertextKeyVersion,
  decryptValue,
  encryptValue,
  generateDataKey,
} from "./envelope";
import { type MasterKeyProvider } from "./master-key";

export interface DataEncryption extends PayloadEncryptor {
  /** Adds a new data key version for the tenant; subsequent `encrypt` calls use it. Returns it. */
  rotateDataKey(tenantId: string): Promise<number>;
  /** Re-wraps the tenant's data keys that are not under the current master key; returns the count. */
  rewrapDataKeys(tenantId: string): Promise<number>;
}

export type DataEncryptionOptions = {
  /** How long the "latest key version of a tenant" is cached (ms). Default 60 000. */
  latestTtlMs?: number;
  /** Clock, for tests. */
  now?: () => number;
};

const MAX_CACHED_KEYS = 1000;

export function createDataEncryption(
  base: DbAdapterBase,
  provider: MasterKeyProvider,
  options: DataEncryptionOptions = {},
): DataEncryption {
  const latestTtl = options.latestTtlMs ?? 60_000;
  const now = options.now ?? Date.now;
  const keys = new Map<string, Buffer>(); // `${tenantId}:${version}` → data key
  const latest = new Map<string, { version: number; until: number }>();

  const keyCtx = (tenantId: string) => ({ tenantId, actor: ANONYMOUS_ACTOR });
  const cacheKey = (tenantId: string, version: number) => `${tenantId.toLowerCase()}:${version}`;
  const remember = (tenantId: string, version: number, key: Buffer) => {
    if (keys.size >= MAX_CACHED_KEYS) keys.clear();
    keys.set(cacheKey(tenantId, version), key);
  };

  type KeyRow = typeof tenantDataKeys.$inferSelect;

  /** The newest key row of the tenant, creating version 1 when there is none. */
  const loadLatest = (tenantId: string): Promise<KeyRow> =>
    base.run(keyCtx(tenantId), async (tx) => {
      const newest = () =>
        tx
          .select()
          .from(tenantDataKeys)
          .where(eq(tenantDataKeys.tenantId, tenantId))
          .orderBy(desc(tenantDataKeys.version))
          .limit(1);
      const existing = (await newest())[0];
      if (existing !== undefined) return existing;
      const dataKey = generateDataKey();
      const { kekId, wrapped } = await provider.wrap(dataKey, tenantId, 1);
      await tx
        .insert(tenantDataKeys)
        .values({ tenantId, version: 1, wrappedKey: wrapped, kekId })
        .onConflictDoNothing();
      // a concurrent first use may have won: always read back what the database holds
      const created = (await newest())[0];
      if (created === undefined) throw new EncryptionError("KEY_NOT_FOUND", "No data key");
      return created;
    });

  const loadVersion = async (tenantId: string, version: number): Promise<KeyRow | undefined> =>
    (
      await base.run(keyCtx(tenantId), (tx) =>
        tx
          .select()
          .from(tenantDataKeys)
          .where(and(eq(tenantDataKeys.tenantId, tenantId), eq(tenantDataKeys.version, version)))
          .limit(1),
      )
    )[0];

  const unwrap = async (row: KeyRow): Promise<Buffer> => {
    const key = await provider.unwrap(row.kekId, row.wrappedKey, row.tenantId, row.version);
    remember(row.tenantId, row.version, key);
    return key;
  };

  const currentKey = async (tenantId: string): Promise<{ version: number; key: Buffer }> => {
    const id = tenantId.toLowerCase();
    const known = latest.get(id);
    if (known !== undefined && known.until > now()) {
      const key = keys.get(cacheKey(id, known.version));
      if (key !== undefined) return { version: known.version, key };
    }
    const row = await loadLatest(id);
    latest.set(id, { version: row.version, until: now() + latestTtl });
    return {
      version: row.version,
      key: keys.get(cacheKey(id, row.version)) ?? (await unwrap(row)),
    };
  };

  return {
    async encrypt(tenantId, plaintext) {
      const { version, key } = await currentKey(tenantId);
      return encryptValue(key, tenantId, version, plaintext);
    },

    async decrypt(tenantId, ciphertext) {
      const version = ciphertextKeyVersion(ciphertext);
      let key = keys.get(cacheKey(tenantId, version));
      if (key === undefined) {
        const row = await loadVersion(tenantId, version);
        // also what a ciphertext of another tenant looks like (RLS hides the row): no oracle
        if (row === undefined) throw new EncryptionError("KEY_NOT_FOUND", "Data key not found");
        key = await unwrap(row);
      }
      return decryptValue(key, tenantId, ciphertext);
    },

    async rotateDataKey(tenantId) {
      const id = tenantId.toLowerCase();
      const version = await base.run(keyCtx(id), async (tx) => {
        const rows = await tx
          .select({ n: sql<number>`coalesce(max(${tenantDataKeys.version}), 0)::int` })
          .from(tenantDataKeys)
          .where(eq(tenantDataKeys.tenantId, id));
        const next = (rows[0]?.n ?? 0) + 1;
        const dataKey = generateDataKey();
        const { kekId, wrapped } = await provider.wrap(dataKey, id, next);
        await tx
          .insert(tenantDataKeys)
          .values({ tenantId: id, version: next, wrappedKey: wrapped, kekId });
        remember(id, next, dataKey);
        return next;
      });
      latest.delete(id);
      return version;
    },

    async rewrapDataKeys(tenantId) {
      const id = tenantId.toLowerCase();
      return base.run(keyCtx(id), async (tx) => {
        const rows = await tx
          .select()
          .from(tenantDataKeys)
          .where(
            and(eq(tenantDataKeys.tenantId, id), ne(tenantDataKeys.kekId, provider.currentKekId)),
          );
        for (const row of rows) {
          const dataKey = await provider.unwrap(
            row.kekId,
            row.wrappedKey,
            row.tenantId,
            row.version,
          );
          const { kekId, wrapped } = await provider.wrap(dataKey, row.tenantId, row.version);
          await tx
            .update(tenantDataKeys)
            .set({ wrappedKey: wrapped, kekId, rewrappedAt: sql`now()` })
            .where(
              and(
                eq(tenantDataKeys.tenantId, id),
                eq(tenantDataKeys.version, row.version),
                eq(tenantDataKeys.kekId, row.kekId),
              ),
            );
        }
        return rows.length;
      });
    },
  };
}

/**
 * The encryptor of a deployment without a master key: every use fails closed with a
 * configuration error instead of ever storing plaintext.
 */
export function failClosedEncryption(reason: string): DataEncryption {
  const fail = (): never => {
    throw new EncryptionError("CONFIG", reason);
  };
  return {
    encrypt: async () => fail(),
    decrypt: async () => fail(),
    rotateDataKey: async () => fail(),
    rewrapDataKeys: async () => fail(),
  };
}
