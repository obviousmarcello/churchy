/**
 * The master key (KEK) of the envelope encryption (D-30, SDD §8.3: "a platform master key held in
 * the secrets manager"). The service depends only on `MasterKeyProvider`, so the environment
 * variable below can be swapped for a KMS or Vault transit key without touching the rest: a
 * provider wraps and unwraps data keys and names the key it used (`kekId`, stored next to the
 * wrapped key so a rotation can tell what still needs rewrapping).
 *
 * `EnvMasterKeyProvider` reads:
 *
 * - `CHURCHY_MASTER_KEY`          current key, base64 of 32 random bytes (`openssl rand -base64 32`)
 * - `CHURCHY_MASTER_KEY_PREVIOUS` optional, comma-separated older keys that may still unwrap data
 *                                 keys until `rewrapDataKeys` has moved them to the current key
 *
 * The key id is a non-secret fingerprint (first 8 bytes of SHA-256 of the key, hex).
 */
import { createHash } from "node:crypto";
import { EncryptionError, KEY_BYTES, unwrapDataKey, wrapDataKey } from "./envelope";

export const MASTER_KEY_ENV = "CHURCHY_MASTER_KEY";
export const MASTER_KEY_PREVIOUS_ENV = "CHURCHY_MASTER_KEY_PREVIOUS";

export interface MasterKeyProvider {
  /** Id of the key new data keys are wrapped with. */
  readonly currentKekId: string;
  /** Wraps a data key under the current master key. */
  wrap(
    dataKey: Buffer,
    tenantId: string,
    version: number,
  ): Promise<{ kekId: string; wrapped: Buffer }>;
  /** Unwraps a data key wrapped under `kekId` (current or a still-configured previous key). */
  unwrap(kekId: string, wrapped: Buffer, tenantId: string, version: number): Promise<Buffer>;
}

/** Non-secret fingerprint of a master key. */
export const kekIdOf = (key: Buffer): string =>
  createHash("sha256").update(key).digest("hex").slice(0, 16);

function parseKey(value: string, name: string): Buffer {
  const key = Buffer.from(value.trim(), "base64");
  // never echo the value: it is a secret
  if (key.length !== KEY_BYTES) {
    throw new EncryptionError(
      "CONFIG",
      `${name} must be base64 of exactly ${KEY_BYTES} bytes (generate one with: openssl rand -base64 32)`,
    );
  }
  return key;
}

/** True when the environment names a master key (set and not blank). */
export const hasMasterKey = (env: NodeJS.ProcessEnv = process.env): boolean =>
  (env[MASTER_KEY_ENV] ?? "").trim() !== "";

export class EnvMasterKeyProvider implements MasterKeyProvider {
  readonly currentKekId: string;
  private readonly keys = new Map<string, Buffer>();
  private readonly current: Buffer;

  /** `EncryptionError("CONFIG")` when `CHURCHY_MASTER_KEY` is missing or malformed (fail closed). */
  constructor(env: NodeJS.ProcessEnv = process.env) {
    const raw = env[MASTER_KEY_ENV] ?? "";
    if (raw.trim() === "") {
      throw new EncryptionError(
        "CONFIG",
        `${MASTER_KEY_ENV} is not set: sensitive data cannot be encrypted or decrypted`,
      );
    }
    this.current = parseKey(raw, MASTER_KEY_ENV);
    this.currentKekId = kekIdOf(this.current);
    this.keys.set(this.currentKekId, this.current);
    for (const part of (env[MASTER_KEY_PREVIOUS_ENV] ?? "").split(",")) {
      if (part.trim() === "") continue;
      const key = parseKey(part, MASTER_KEY_PREVIOUS_ENV);
      this.keys.set(kekIdOf(key), key);
    }
  }

  async wrap(dataKey: Buffer, tenantId: string, version: number) {
    return {
      kekId: this.currentKekId,
      wrapped: wrapDataKey(this.current, dataKey, tenantId, version),
    };
  }

  async unwrap(kekId: string, wrapped: Buffer, tenantId: string, version: number) {
    const key = this.keys.get(kekId);
    if (key === undefined) {
      throw new EncryptionError(
        "KEY_NOT_FOUND",
        `The master key ${kekId} is not configured (add it to ${MASTER_KEY_PREVIOUS_ENV})`,
      );
    }
    return unwrapDataKey(key, wrapped, tenantId, version);
  }
}
