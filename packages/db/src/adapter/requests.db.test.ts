/**
 * S1 D-30 / S3 [BE]: the encrypted, access-logged `requests` repository and the encryption service
 * against a real DISPOSABLE Postgres (TEST_DATABASE_URL, CI job "Database"), as `churchy_app`
 * (RLS applies). Covers what the shared contract suite cannot see: no plaintext in the database,
 * who-read-what logging, tenant-bound keys, key and master-key rotation, fail-closed behaviour.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isContractError, type Ctx } from "@churchy/contracts";
import { CONTRACT_ENV, contractDataset } from "@churchy/data-mock/testing";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, createPool } from "../client";
import { createDataEncryption, type DataEncryption } from "../crypto/data-encryption";
import { EnvMasterKeyProvider } from "../crypto/master-key";
import { createTestEncryption, testMasterKeyEnv } from "../crypto/testing";
import { migrateUp } from "../migrate";
import { APP_ROLE } from "../rls";
import { tenantDataKeys } from "../schema";
import { prepareDataset, seedDataset } from "../seed/demo";
import { demoUuid } from "../seed/ids";
import { createDbAdapterBase, type DbAdapterBase } from "./base";
import { dbContact } from "./contact";
import { dbRequests } from "./requests";

const url = process.env.TEST_DATABASE_URL;
const unsafeEnv = ["staging", "production"].includes(process.env.APP_ENV ?? "");
const AUTH_STUB = fileURLToPath(new URL("../../sql/supabase-auth-stub.sql", import.meta.url));

const A = demoUuid(CONTRACT_ENV.tenantA);
const B = demoUuid(CONTRACT_ENV.tenantB);
const actorA = { userId: demoUuid(CONTRACT_ENV.actorA.userId), personId: null };
const actorB = { userId: demoUuid(CONTRACT_ENV.actorB.userId), personId: null };
const staffA: Ctx = { tenantId: A, actor: actorA };
const staffB: Ctx = { tenantId: B, actor: actorB };
const visitorA: Ctx = { tenantId: A, actor: { userId: null, personId: null } };

const MARKER = "TITKOS-JELZO-4711";
const NOTE_MARKER = "BELSO-JEGYZET-0815";

let counter = 0;
const uniq = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(counter += 1)}`;

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return isContractError(error) ? error.code : `other: ${String(error)}`;
  }
  return "resolved";
}

describe.skipIf(!url || unsafeEnv)(
  "requests: encryption and access log (TEST_DATABASE_URL)",
  () => {
    let owner: pg.Pool;
    let app: pg.Pool;
    let base: DbAdapterBase;
    let encryption: DataEncryption;
    let requests: ReturnType<typeof dbRequests>;

    beforeAll(async () => {
      owner = createPool(url);
      const { rows } = await owner.query<{ exists: boolean }>(
        "select to_regclass('auth.users') is not null as exists",
      );
      if (!rows[0]?.exists) await owner.query(readFileSync(AUTH_STUB, "utf8"));
      await migrateUp(owner);
      await seedDataset(createDb(owner), prepareDataset(contractDataset()), { appEnv: "test" });
      app = new pg.Pool({ connectionString: url, max: 5, options: `-c role=${APP_ROLE}` });
      base = createDbAdapterBase(createDb(app));
      encryption = createTestEncryption(createDb(app));
      requests = dbRequests(base, encryption);
    });

    afterAll(async () => {
      await app?.end();
      await owner?.end();
    });

    const makeForm = (ctx: Ctx = staffA, prefix = "KER") =>
      requests.upsertForm(ctx, {
        key: uniq("keresztelo"),
        title: "Keresztelési bejelentés",
        referencePrefix: prefix,
        fields: [
          { type: "text", key: "gyermekNeve", label: "A gyermek neve", required: true },
          { type: "textarea", key: "megjegyzes", label: "Megjegyzés", required: false },
        ],
      });
    const submit = async (formKey: string, ctx: Ctx = visitorA) =>
      requests.submit(ctx, {
        formKey,
        data: { gyermekNeve: "Minta Bence", megjegyzes: MARKER },
        consent: true,
        consentTextHash: "sha256-adatkezeles-v1",
      });

    describe("D-30 AC1: a raw database dump contains no plaintext", () => {
      it("stores request data, notes and the contact message only as ciphertext", async () => {
        const form = await makeForm();
        const receipt = await submit(form.key);
        await requests.addNote(staffA, receipt.id, `Visszahívtuk. ${NOTE_MARKER}`);
        await dbContact(base, encryption).submit(visitorA, {
          name: "Minta Mária",
          email: "minta.maria@example.test",
          subject: "Érdeklődés",
          message: `Kérdés. ${MARKER}`,
          consent: true,
        });

        // everything the encryption and the data touched, as the text a dump would contain
        const dump = await owner.query<{ t: string }>(
          `select t::text as t from pastoral_requests t
         union all select t::text from contact_messages t
         union all select t::text from tenant_data_keys t
         union all select t::text from access_log t
         union all select t::text from request_sequences t`,
        );
        expect(dump.rows.length).toBeGreaterThan(3);
        const blob = dump.rows.map((r) => r.t).join("\n");
        const hex = (s: string) => Buffer.from(s, "utf8").toString("hex");
        for (const marker of [MARKER, NOTE_MARKER, "Minta Bence", "Minta Mária"]) {
          expect(blob).not.toContain(marker);
          expect(blob.toLowerCase()).not.toContain(hex(marker));
        }
      });

      it("the data key in the database is wrapped: it is not the key that encrypts", async () => {
        const keys = await owner.query<{ wrapped_key: Buffer; kek_id: string }>(
          "select wrapped_key, kek_id from tenant_data_keys where tenant_id = $1 order by version",
          [A],
        );
        expect(keys.rows.length).toBeGreaterThanOrEqual(1);
        expect(keys.rows[0]!.wrapped_key).toHaveLength(12 + 32 + 16);
        expect(keys.rows[0]!.kek_id).toMatch(/^[0-9a-f]{16}$/);
      });
    });

    describe("round trip and policy", () => {
      it("returns what was submitted to staff, nothing to visitors, other churches and the diocese", async () => {
        const form = await makeForm();
        const receipt = await submit(form.key);
        const stored = await requests.get(staffA, receipt.id);
        expect(stored?.data).toEqual({ gyermekNeve: "Minta Bence", megjegyzes: MARKER });
        expect(await requests.get(visitorA, receipt.id)).toBeNull();
        expect(await requests.get(staffB, receipt.id)).toBeNull();
        expect(await requests.list(visitorA)).toEqual([]);
        expect(await requests.list({ orgId: demoUuid(CONTRACT_ENV.orgId), actor: actorA })).toEqual(
          [],
        );
        expect(await requests.get(staffA, "nem-uuid")).toBeNull();
      });

      it("numbers references per prefix and year, gapless across purges", async () => {
        const form = await makeForm(staffA, "PRF");
        const first = await submit(form.key);
        const second = await submit(form.key);
        const serial = (r: string) => Number(r.split("-")[2]);
        expect(first.reference).toMatch(/^PRF-\d{4}-\d{4,}$/);
        expect(serial(second.reference)).toBe(serial(first.reference) + 1);
        await requests.setStatus(staffA, second.id, "lezart");
        expect(await requests.purgeExpired(staffA, "2999-01-05T10:00:00+01:00")).toBeGreaterThan(0);
        const third = await submit(form.key);
        expect(serial(third.reference)).toBe(serial(second.reference) + 1);
      });

      it("keeps both notes of two concurrent appends", async () => {
        const form = await makeForm();
        const receipt = await submit(form.key);
        await Promise.all([
          requests.addNote(staffA, receipt.id, "első"),
          requests.addNote(staffA, receipt.id, "második"),
          requests.addNote(staffA, receipt.id, "harmadik"),
        ]);
        const notes = (await requests.get(staffA, receipt.id))?.notes.map((n) => n.body) ?? [];
        expect([...notes].sort()).toEqual(["első", "harmadik", "második"].sort());
      });

      it("refuses an assignee who is not a member of the church", async () => {
        const form = await makeForm();
        const receipt = await submit(form.key);
        expect(await codeOf(requests.assign(staffA, receipt.id, actorB.userId))).toBe("NOT_FOUND");
        expect((await requests.assign(staffA, receipt.id, actorA.userId)).assigneeUserId).toBe(
          actorA.userId,
        );
      });
    });

    describe("access log (NFR-17)", () => {
      type LogRow = { actor_user_id: string | null; action: string; entity_id: string | null };
      const logOf = async (entityId: string) =>
        (
          await owner.query<LogRow>(
            "select actor_user_id, action, entity_id from access_log where entity_id = $1 order by at, id",
            [entityId],
          )
        ).rows;

      it("records who read which request: get, list and the changes that return the request", async () => {
        const form = await makeForm();
        const receipt = await submit(form.key);
        expect(await logOf(receipt.id)).toEqual([]); // submitting is not a read

        await requests.get(staffA, receipt.id);
        await requests.list(staffA, { formKey: form.key });
        await requests.assign(staffA, receipt.id, actorA.userId);
        await requests.addNote(staffA, receipt.id, "Egyeztettünk.");
        await requests.setStatus(staffA, receipt.id, "folyamatban");

        const log = await logOf(receipt.id);
        expect(log.map((r) => r.action)).toEqual(["read", "list", "assign", "note", "status"]);
        expect(log.every((r) => r.actor_user_id === actorA.userId)).toBe(true);
      });

      it("logs nothing for visitors and for requests that are not found", async () => {
        const form = await makeForm();
        const receipt = await submit(form.key);
        const count = async () =>
          Number((await owner.query("select count(*) as n from access_log")).rows[0].n);
        const before = await count();
        await requests.get(visitorA, receipt.id);
        await requests.list(visitorA);
        await requests.get(staffB, receipt.id); // another church: no row, no entry
        await requests.get(staffA, "00000000-0000-4000-8000-000000000000");
        expect(await count()).toBe(before);
      });

      it("holds ids and facts only, and records the purge count", async () => {
        const form = await makeForm();
        const receipt = await submit(form.key);
        await requests.get(staffA, receipt.id);
        await requests.setStatus(staffA, receipt.id, "lezart");
        const purged = await requests.purgeExpired(staffA, "2999-01-05T10:00:00+01:00");
        const event = await owner.query<{ detail: { purged: number }; entity_id: string | null }>(
          "select detail, entity_id from access_log where tenant_id = $1 and action = 'purge' order by at desc limit 1",
          [A],
        );
        expect(event.rows[0]).toEqual({ detail: { purged }, entity_id: null });
        const all = await owner.query<{ t: string }>("select t::text as t from access_log t");
        expect(all.rows.join()).not.toContain("Minta Bence");
        // the entry outlives the purged request
        expect((await logOf(receipt.id)).map((r) => r.action)).toContain("read");
      });

      it("is append-only and tenant-scoped for the application role", async () => {
        const form = await makeForm();
        const receipt = await submit(form.key);
        await requests.get(staffA, receipt.id);
        const asApp = async (tenant: string, statement: string) => {
          const client = await app.connect();
          try {
            await client.query("begin");
            await client.query("select set_config('app.tenant_id', $1, true)", [tenant]);
            return await client.query(statement);
          } finally {
            await client.query("rollback");
            client.release();
          }
        };
        await expect(asApp(A, "update access_log set action = 'x'")).rejects.toThrow(
          /permission denied/,
        );
        await expect(asApp(A, "delete from access_log")).rejects.toThrow(/permission denied/);
        const fromB = await asApp(B, "select 1 from access_log");
        const fromA = await asApp(A, "select 1 from access_log");
        expect(fromA.rowCount).toBeGreaterThan(0);
        expect(fromB.rows.length).toBe(0); // B's own log has no entries of A
      });
    });

    describe("fail closed", () => {
      it("without an encryptor nothing is stored and nothing is decrypted", async () => {
        const form = await makeForm();
        const receipt = await submit(form.key);
        const bare = dbRequests(base);
        const before = await owner.query("select count(*)::int as n from pastoral_requests");
        await expect(
          bare.submit(visitorA, {
            formKey: form.key,
            data: { gyermekNeve: "Minta Bence" },
            consent: true,
            consentTextHash: "sha256-adatkezeles-v1",
          }),
        ).rejects.toThrow(/encrypted/);
        await expect(bare.list(staffA)).rejects.toThrow(/encrypted/);
        await expect(bare.get(staffA, receipt.id)).rejects.toThrow(/encrypted/);
        await expect(bare.addNote(staffA, receipt.id, "x")).rejects.toThrow(/encrypted/);
        expect(await owner.query("select count(*)::int as n from pastoral_requests")).toMatchObject(
          {
            rows: before.rows,
          },
        );
      });

      it("a wrong master key cannot read what another one wrote", async () => {
        const form = await makeForm();
        const receipt = await submit(form.key);
        const other = dbRequests(base, createTestEncryption(createDb(app)));
        // the key rows exist, but they name a master key that this deployment does not have
        await expect(other.get(staffA, receipt.id)).rejects.toMatchObject({
          code: "KEY_NOT_FOUND",
        });
      });

      it("ciphertext moved to another church's row does not decrypt", async () => {
        const form = await makeForm();
        const receipt = await submit(form.key);
        const { rows } = await owner.query<{ data_enc: Buffer }>(
          "select data_enc from pastoral_requests where id = $1",
          [receipt.id],
        );
        await expect(encryption.decrypt(B, rows[0]!.data_enc)).rejects.toMatchObject({
          code: expect.stringMatching(/KEY_NOT_FOUND|DECRYPT/),
        });
      });
    });

    describe("key rotation (D-30 AC3)", () => {
      it("a new data key version leaves old values readable and is used for new writes", async () => {
        const form = await makeForm();
        const before = await submit(form.key);
        const old = await owner.query<{ data_enc: Buffer }>(
          "select data_enc from pastoral_requests where id = $1",
          [before.id],
        );
        const version = await encryption.rotateDataKey(A);
        expect(version).toBeGreaterThanOrEqual(2);

        const after = await submit(form.key);
        const next = await owner.query<{ data_enc: Buffer }>(
          "select data_enc from pastoral_requests where id = $1",
          [after.id],
        );
        expect(old.rows[0]!.data_enc.readUInt32BE(1)).toBeLessThan(version);
        expect(next.rows[0]!.data_enc.readUInt32BE(1)).toBe(version);
        expect((await requests.get(staffA, before.id))?.data.megjegyzes).toBe(MARKER);
        expect((await requests.get(staffA, after.id))?.data.megjegyzes).toBe(MARKER);
      });

      it("rewrap moves the data keys to a new master key; the old one is then not needed", async () => {
        const keyEnv = testMasterKeyEnv();
        const first = createDataEncryption(
          createDbAdapterBase(createDb(app)),
          new EnvMasterKeyProvider(keyEnv),
        );
        const secret = await first.encrypt(B, "belső tartalom");
        await first.rotateDataKey(B);

        const rotated = testMasterKeyEnv([keyEnv.CHURCHY_MASTER_KEY!]);
        const withBoth = createDataEncryption(
          createDbAdapterBase(createDb(app)),
          new EnvMasterKeyProvider(rotated),
        );
        expect(await withBoth.decrypt(B, secret)).toBe("belső tartalom"); // previous key still unwraps
        expect(await withBoth.rewrapDataKeys(B)).toBeGreaterThanOrEqual(1);
        expect(await withBoth.rewrapDataKeys(B)).toBe(0); // idempotent

        const newOnly = createDataEncryption(
          createDbAdapterBase(createDb(app)),
          new EnvMasterKeyProvider({ CHURCHY_MASTER_KEY: rotated.CHURCHY_MASTER_KEY }),
        );
        expect(await newOnly.decrypt(B, secret)).toBe("belső tartalom");
        const kek = await owner.query<{ kek_id: string }>(
          "select distinct kek_id from tenant_data_keys where tenant_id = $1",
          [B],
        );
        expect(kek.rows).toHaveLength(1);
        // and the old master key alone no longer works
        const oldOnly = createDataEncryption(
          createDbAdapterBase(createDb(app)),
          new EnvMasterKeyProvider(keyEnv),
        );
        await expect(oldOnly.decrypt(B, secret)).rejects.toMatchObject({ code: "KEY_NOT_FOUND" });
      });

      it("keys of one church are invisible to another's context", async () => {
        await encryption.encrypt(A, "x");
        const asB = await base.run({ tenantId: B, actor: actorB }, (tx) =>
          tx
            .select({ tenantId: tenantDataKeys.tenantId })
            .from(tenantDataKeys)
            .where(eq(tenantDataKeys.tenantId, A)),
        );
        expect(asB).toEqual([]);
      });
    });
  },
);
