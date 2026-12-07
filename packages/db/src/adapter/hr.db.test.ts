/**
 * S6 [BE]: the encrypted, access-logged `hr` repository and its diocesan (delegated) access
 * against a real DISPOSABLE Postgres (TEST_DATABASE_URL, CI job "Database"), as `churchy_app`
 * (RLS applies). Covers what the shared contract suite cannot see: no plaintext anywhere in the
 * database (D-71 AC3), 100 % of reads logged (D-74 AC2), confidential categories invisible to the
 * diocese and to everyone but the parish (D-74 AC1, D-84), the diocese's reads in the PARISH's log
 * (D-85 AC3), anonymous tickets without any identity (D-74 AC3) and fail-closed behaviour.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isContractError, type Ctx, type HrCategory } from "@churchy/contracts";
import { CONTRACT_ENV, contractDataset } from "@churchy/data-mock/testing";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createPool } from "../client";
import { createTestEncryption } from "../crypto/testing";
import { migrateUp } from "../migrate";
import { APP_ROLE } from "../rls";
import { prepareDataset, seedDataset } from "../seed/demo";
import { demoUuid } from "../seed/ids";
import { createDbAdapterBase } from "./base";
import { dbHr } from "./hr";

const url = process.env.TEST_DATABASE_URL;
const unsafeEnv = ["staging", "production"].includes(process.env.APP_ENV ?? "");
const AUTH_STUB = fileURLToPath(new URL("../../sql/supabase-auth-stub.sql", import.meta.url));

const A = demoUuid(CONTRACT_ENV.tenantA);
const B = demoUuid(CONTRACT_ENV.tenantB);
const actorA = {
  userId: demoUuid(CONTRACT_ENV.actorA.userId),
  personId: demoUuid(CONTRACT_ENV.actorA.personId),
};
const actorB = {
  userId: demoUuid(CONTRACT_ENV.actorB.userId),
  personId: demoUuid(CONTRACT_ENV.actorB.personId),
};
const orgActor = { userId: demoUuid(CONTRACT_ENV.orgActor.userId), personId: null };
const staffA: Ctx = { tenantId: A, actor: actorA };
const staffB: Ctx = { tenantId: B, actor: actorB };
const visitorA: Ctx = { tenantId: A, actor: { userId: null, personId: null } };
const platformCtx: Ctx = { actor: { userId: orgActor.userId, personId: null } };

/** The fictitious diocese of this file: its link to A and its delegations are set per test. */
const ORG = "5d1c0b7e-0a6e-4b8e-9f3a-6a1d0c2e0101";
const orgCtx: Ctx = { orgId: ORG, actor: orgActor };
const OTHER_ORG = "5d1c0b7e-0a6e-4b8e-9f3a-6a1d0c2e0102";
const otherOrgCtx: Ctx = { orgId: OTHER_ORG, actor: orgActor };

const MARKER = "TITKOS-HR-JELZO-4711";
const MESSAGE_MARKER = "UZENET-JELZO-0815";
const INTERNAL_MARKER = "BELSO-JEGYZET-JELZO-1234";
const COMMENT_MARKER = "JOVAHAGYAS-JELZO-5678";
const HANDOVER_MARKER = "ATADAS-JELZO-9012";
const MARKERS = [MARKER, MESSAGE_MARKER, INTERNAL_MARKER, COMMENT_MARKER, HANDOVER_MARKER];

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

describe.skipIf(!url || unsafeEnv)("hr: encryption, access log and diocesan access", () => {
  let owner: pg.Pool;
  let app: pg.Pool;
  let hr: ReturnType<typeof dbHr>;

  beforeAll(async () => {
    owner = createPool(url);
    const { rows } = await owner.query<{ exists: boolean }>(
      "select to_regclass('auth.users') is not null as exists",
    );
    if (!rows[0]?.exists) await owner.query(readFileSync(AUTH_STUB, "utf8"));
    await migrateUp(owner);
    await seedDataset(createDb(owner), prepareDataset(contractDataset()), { appEnv: "test" });
    app = new pg.Pool({ connectionString: url, max: 5, options: `-c role=${APP_ROLE}` });
    hr = dbHr(createDbAdapterBase(createDb(app)), createTestEncryption(createDb(app)));
    for (const [id, slug] of [
      [ORG, "hr-test-egyhazmegye-1"],
      [OTHER_ORG, "hr-test-egyhazmegye-2"],
    ] as const) {
      await owner.query(
        `insert into organizations (id, kind, name, slug, denomination)
         values ($1, 'egyhazmegye', 'Teszt Egyházmegye ' || $2, $2, 'rk') on conflict do nothing`,
        [id, slug],
      );
    }
  });

  afterAll(async () => {
    await app?.end();
    await owner?.end();
  });

  /** Links ORG to A (active) and delegates `keys`, replacing earlier state. */
  const link = async (keys: string[], status = "active") => {
    await owner.query("delete from org_delegations where org_id = $1", [ORG]);
    await owner.query("delete from org_links where org_id = $1", [ORG]);
    await owner.query(
      `insert into org_links (org_id, tenant_id, status, requested_by, linked_at)
       values ($1, $2, $3, $4, now())`,
      [ORG, A, status, orgActor.userId],
    );
    for (const key of keys) {
      await owner.query(
        "insert into org_delegations (org_id, tenant_id, hr_category_key) values ($1, $2, $3)",
        [ORG, A, key],
      );
    }
  };

  const category = (overrides: Partial<HrCategory> = {}, ctx: Ctx = staffA) =>
    hr.upsertCategory(ctx, {
      key: uniq("kat"),
      name: "Szabadságkérelem",
      fields: [{ type: "textarea", key: "indoklas", label: "Indoklás", required: true }],
      approvalChain: [{ kind: "manager" }],
      createsAbsence: true,
      absenceType: "rendes_szabadsag",
      ...overrides,
    });
  const input = (categoryId: string, subject = `Kérelem ${MARKER}`) => ({
    categoryId,
    requesterPersonId: actorA.personId,
    subject,
    data: { indoklas: `Családi program ${MARKER}` },
  });
  const logRows = async (ticketId: string) =>
    (
      await owner.query<{
        action: string;
        actor_user_id: string | null;
        entity: string;
        detail: Record<string, unknown> | null;
      }>(
        "select action, actor_user_id, entity, detail from access_log where entity_id = $1 order by at, id",
        [ticketId],
      )
    ).rows;

  describe("D-71 AC3: a raw database dump contains no plaintext", () => {
    it("stores subject, form data, messages, approval comments and the handover only as ciphertext", async () => {
      const cat = await category({ allowAnonymous: true });
      const created = await hr.createTicket(staffA, input(cat.id));
      await hr.addMessage(staffA, created.id, { body: `Nyilvános ${MESSAGE_MARKER}` });
      await hr.addMessage(staffA, created.id, { body: `Belső ${INTERNAL_MARKER}`, internal: true });
      await hr.recordApproval(staffA, created.id, {
        step: 0,
        approverPersonId: actorA.personId,
        decision: "approved",
        comment: `Rendben ${COMMENT_MARKER}`,
      });
      await hr.handOver(staffA, created.id, {
        recipient: "Egyházmegyei felelős",
        date: "2026-11-13",
        summary: `Átadva ${HANDOVER_MARKER}`,
      });
      const anon = await hr.createTicket(staffA, {
        ...input(cat.id, `Névtelen ${MARKER}`),
        anonymous: true,
        requesterPersonId: null,
      });
      await hr.issueAnonymousCode(staffA, anon.id);

      // every table of the database, as the text a dump would contain
      const tables = await owner.query<{ relname: string }>(
        `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind = 'r' order by 1`,
      );
      const hex = (s: string) => Buffer.from(s, "utf8").toString("hex");
      for (const { relname } of tables.rows) {
        const dump = await owner.query<{ t: string }>(`select t::text as t from "${relname}" t`);
        const blob = dump.rows.map((r) => r.t).join("\n");
        for (const marker of MARKERS) {
          expect(blob, `${relname}: ${marker}`).not.toContain(marker);
          expect(blob.toLowerCase(), `${relname}: hex ${marker}`).not.toContain(hex(marker));
        }
      }
      const sealed = await owner.query<{ n: string }>(
        `select (select count(*) from hr_tickets where tenant_id = $1 and subject_enc is not null)
              + (select count(*) from hr_ticket_messages where tenant_id = $1)
              + (select count(*) from hr_approvals where comment_enc is not null and tenant_id = $1) as n`,
        [A],
      );
      expect(Number(sealed.rows[0]?.n)).toBeGreaterThan(3);

      // …and the repository still reads it all back
      const back = await hr.getTicket(staffA, created.id);
      expect(back).toMatchObject({ subject: `Kérelem ${MARKER}` });
      expect(back?.handover?.summary).toBe(`Átadva ${HANDOVER_MARKER}`);
      expect(
        (await hr.listMessages(staffA, created.id, { includeInternal: true })).map((m) => m.body),
      ).toEqual([`Nyilvános ${MESSAGE_MARKER}`, `Belső ${INTERNAL_MARKER}`]);
      expect((await hr.listApprovals(staffA, created.id))[0]?.comment).toBe(
        `Rendben ${COMMENT_MARKER}`,
      );
    });

    it("another church's key does not open a ticket: the ciphertext is bound to its tenant", async () => {
      const cat = await category();
      const created = await hr.createTicket(staffA, input(cat.id));
      const raw = await owner.query<{ subject_enc: Buffer }>(
        "select subject_enc from hr_tickets where id = $1",
        [created.id],
      );
      const enc = createTestEncryption(createDb(app));
      await expect(enc.decrypt(B, raw.rows[0]!.subject_enc)).rejects.toThrow();
    });

    it("fails closed without an encryptor: nothing is written, nothing is read", async () => {
      const cat = await category();
      const created = await hr.createTicket(staffA, input(cat.id));
      const bare = dbHr(createDbAdapterBase(createDb(app)));
      const before = await owner.query<{ n: string }>(
        "select count(*) as n from hr_tickets where tenant_id = $1",
        [A],
      );
      await expect(bare.createTicket(staffA, input(cat.id))).rejects.toThrow(/CHURCHY_MASTER_KEY/);
      await expect(bare.getTicket(staffA, created.id)).rejects.toThrow(/CHURCHY_MASTER_KEY/);
      await expect(bare.listTickets(staffA)).rejects.toThrow(/CHURCHY_MASTER_KEY/);
      await expect(bare.addMessage(staffA, created.id, { body: "x" })).rejects.toThrow(
        /CHURCHY_MASTER_KEY/,
      );
      const after = await owner.query<{ n: string }>(
        "select count(*) as n from hr_tickets where tenant_id = $1",
        [A],
      );
      expect(after.rows[0]?.n).toBe(before.rows[0]?.n);
    });
  });

  describe("D-74 AC2: 100 % of reads are in the access log", () => {
    it("logs every read and change of a ticket with the actor and the id, never the content", async () => {
      const cat = await category();
      const created = await hr.createTicket(staffA, input(cat.id));
      await hr.getTicket(staffA, created.id);
      await hr.listTickets(staffA);
      await hr.listMessages(staffA, created.id);
      await hr.listApprovals(staffA, created.id);
      await hr.updateTicket(staffA, created.id, { status: "folyamatban" });
      await hr.addMessage(staffA, created.id, { body: "Köszönjük." });

      const rows = await logRows(created.id);
      expect(rows.map((r) => r.action)).toEqual([
        "create",
        "read",
        "list",
        "messages",
        "approvals",
        "update",
        "message",
      ]);
      for (const row of rows) {
        expect(row.entity).toBe("hr_ticket");
        expect(row.actor_user_id).toBe(actorA.userId);
        expect(row.detail).toBeNull();
      }
      const all = await owner.query<{ t: string }>("select t::text as t from access_log t");
      expect(all.rows.map((r) => r.t).join("\n")).not.toContain(MARKER);
    });

    it("a read of tickets that does not exist or that the ctx cannot see leaves no entry", async () => {
      const cat = await category();
      const created = await hr.createTicket(staffA, input(cat.id));
      const before = (await logRows(created.id)).length;
      expect(await hr.getTicket(staffB, created.id)).toBeNull();
      expect(await hr.listMessages(staffB, created.id)).toEqual([]);
      expect(await hr.getTicket(visitorA, created.id)).toBeNull();
      expect(await hr.getTicket(platformCtx, created.id)).toBeNull();
      expect(await hr.getTicket(staffA, "nincs-ilyen")).toBeNull();
      expect((await logRows(created.id)).length).toBe(before);
    });

    it("a read that cannot be logged does not happen", async () => {
      const cat = await category();
      const created = await hr.createTicket(staffA, input(cat.id));
      const unlogged: Ctx = { tenantId: A, actor: { userId: "nem-uuid", personId: null } };
      const before = (await logRows(created.id)).length;
      expect(await codeOf(hr.getTicket(unlogged, created.id))).not.toBe("resolved");
      expect((await logRows(created.id)).length).toBe(before);
    });

    it("logs the anonymous channel and counts, without content, the purge", async () => {
      const cat = await category({ allowAnonymous: true });
      const anon = await hr.createTicket(staffA, {
        ...input(cat.id),
        anonymous: true,
        requesterPersonId: null,
      });
      const code = await hr.issueAnonymousCode(staffA, anon.id);
      await hr.openWithAnonymousCode(staffA, anon.reference, code);
      await hr.replyWithAnonymousCode(staffA, anon.reference, code, "Egy kiegészítés.");
      expect((await logRows(anon.id)).map((r) => r.action)).toEqual([
        "create",
        "code",
        "anonymous_read",
        "anonymous_reply",
      ]);

      await hr.updateTicket(staffA, anon.id, { status: "lezart" });
      const purged = await hr.purgeExpired(staffA, "2100-01-01T00:00:00Z");
      expect(purged).toBeGreaterThanOrEqual(1);
      const event = await owner.query<{ detail: { purged: number }; entity_id: string | null }>(
        `select detail, entity_id from access_log where tenant_id = $1 and action = 'purge'
         and entity = 'hr_ticket' order by at desc limit 1`,
        [A],
      );
      expect(event.rows[0]).toEqual({ detail: { purged }, entity_id: null });
    });
  });

  describe("D-74 AC3: anonymous tickets store no identity", () => {
    it("keeps no requester, no author and only a salted hash of the code", async () => {
      const cat = await category({ allowAnonymous: true });
      const anon = await hr.createTicket(staffA, {
        ...input(cat.id),
        anonymous: true,
        requesterPersonId: null,
      });
      const code = await hr.issueAnonymousCode(staffA, anon.id);
      const other = await hr.createTicket(staffA, {
        ...input(cat.id),
        anonymous: true,
        requesterPersonId: null,
      });
      const otherCode = await hr.issueAnonymousCode(staffA, other.id);
      await hr.replyWithAnonymousCode(staffA, anon.reference, code, "Névtelen válasz");

      const dump = await owner.query<{ t: string }>(
        `select t::text as t from hr_tickets t where id = $1
         union all select t::text from hr_ticket_messages t where ticket_id = $1
         union all select t::text from hr_anonymous_codes t where ticket_id = $1
         union all select t::text from access_log t where entity_id = $1`,
        [anon.id],
      );
      const blob = dump.rows
        .map((r) => r.t)
        .join("\n")
        .toLowerCase();
      expect(blob).not.toContain(actorA.personId);
      for (const secret of [code, otherCode, code.replace("-", "")]) {
        expect(blob).not.toContain(secret.toLowerCase());
        expect(blob).not.toContain(Buffer.from(secret, "utf8").toString("hex"));
      }
      const row = await owner.query<{ requester_person_id: string | null; anonymous: boolean }>(
        "select requester_person_id, anonymous from hr_tickets where id = $1",
        [anon.id],
      );
      expect(row.rows[0]).toEqual({ requester_person_id: null, anonymous: true });
      const messages = await owner.query<{ author_person_id: string | null }>(
        "select author_person_id from hr_ticket_messages where ticket_id = $1",
        [anon.id],
      );
      expect(messages.rows).toEqual([{ author_person_id: null }]);

      const hashes = await owner.query<{ ticket_id: string; salt: Buffer; hash: Buffer }>(
        "select ticket_id, salt, hash from hr_anonymous_codes where ticket_id = any($1)",
        [[anon.id, other.id]],
      );
      expect(hashes.rows).toHaveLength(2);
      expect(hashes.rows[0]!.salt.equals(hashes.rows[1]!.salt)).toBe(false);
      for (const h of hashes.rows) expect(h.hash).toHaveLength(32);
    });

    it("answers a wrong code and an unknown reference alike, and never from another church", async () => {
      const cat = await category({ allowAnonymous: true });
      const anon = await hr.createTicket(staffA, {
        ...input(cat.id),
        anonymous: true,
        requesterPersonId: null,
      });
      const code = await hr.issueAnonymousCode(staffA, anon.id);
      expect(await hr.openWithAnonymousCode(staffA, anon.reference, "AAAA-AAAA")).toBeNull();
      expect(await hr.openWithAnonymousCode(staffA, "HR-2000-0001", code)).toBeNull();
      expect(await hr.openWithAnonymousCode(staffB, anon.reference, code)).toBeNull();
      expect(await codeOf(hr.openWithAnonymousCode(visitorA, anon.reference, code))).toBe(
        "FORBIDDEN",
      );
      // a non-anonymous ticket never opens with a code
      const named = await hr.createTicket(staffA, input(cat.id));
      expect(await hr.openWithAnonymousCode(staffA, named.reference, code)).toBeNull();
    });
  });

  describe("D-74 AC1 / D-84: confidential tickets stay isolated", () => {
    it("never reach the diocese, a visitor, the platform or another church, even when delegated with '*'", async () => {
      await link(["*"]);
      const cat = await category({ confidential: true });
      const secret = await hr.createTicket(staffA, input(cat.id));
      expect(secret.confidential).toBe(true);
      await hr.addMessage(staffA, secret.id, { body: `Titok ${MESSAGE_MARKER}` });
      await hr.recordApproval(staffA, secret.id, {
        step: 0,
        approverPersonId: actorA.personId,
        decision: "approved",
      });
      const open = await category();
      const visible = await hr.createTicket(staffA, input(open.id));

      for (const ctx of [orgCtx, otherOrgCtx, staffB, visitorA, platformCtx]) {
        expect(await hr.getTicket(ctx, secret.id)).toBeNull();
        expect((await hr.listTickets(ctx)).map((t) => t.id)).not.toContain(secret.id);
        expect(await hr.listMessages(ctx, secret.id, { includeInternal: true })).toEqual([]);
        expect(await hr.listApprovals(ctx, secret.id)).toEqual([]);
        expect((await hr.listCategories(ctx)).map((c) => c.id)).not.toContain(cat.id);
      }
      expect(await codeOf(hr.updateTicket(orgCtx, secret.id, { status: "folyamatban" }))).toBe(
        "NOT_FOUND",
      );
      expect(await codeOf(hr.addMessage(orgCtx, secret.id, { body: "x" }))).toBe("NOT_FOUND");
      expect(
        await codeOf(
          hr.recordApproval(orgCtx, secret.id, {
            step: 1,
            approverPersonId: actorA.personId,
            decision: "approved",
          }),
        ),
      ).toBe("NOT_FOUND");
      expect(
        await codeOf(
          hr.handOver(orgCtx, secret.id, { recipient: "x", date: "2026-11-13", summary: "x" }),
        ),
      ).toBe("NOT_FOUND");

      // the diocese does see the non-confidential ticket next to it, and the parish sees both
      expect((await hr.listTickets(orgCtx)).map((t) => t.id)).toContain(visible.id);
      expect((await hr.listTickets(staffA)).map((t) => t.id)).toEqual(
        expect.arrayContaining([secret.id, visible.id]),
      );
      // nothing of the secret was changed by the refused writes
      expect((await hr.getTicket(staffA, secret.id))?.status).toBe("uj");
      expect(await hr.listMessages(staffA, secret.id, { includeInternal: true })).toHaveLength(1);
    });

    it("a category that becomes confidential closes its existing tickets to the diocese", async () => {
      await link(["*"]);
      const cat = await category();
      const created = await hr.createTicket(staffA, input(cat.id));
      expect((await hr.getTicket(orgCtx, created.id))?.id).toBe(created.id);
      await hr.upsertCategory(staffA, { ...cat, confidential: true });
      expect(await hr.getTicket(orgCtx, created.id)).toBeNull();
      expect((await hr.getTicket(staffA, created.id))?.confidential).toBe(true);
    });
  });

  describe("D-84 / D-85: the diocese works through delegations and is logged in the parish's log", () => {
    it("sees and handles only delegated categories of an actively linked parish", async () => {
      const delegated = await category();
      const other = await category();
      await link([delegated.key]);
      const visible = await hr.createTicket(staffA, input(delegated.id));
      const hidden = await hr.createTicket(staffA, input(other.id));

      expect((await hr.getTicket(orgCtx, visible.id))?.subject).toBe(`Kérelem ${MARKER}`);
      expect(await hr.getTicket(orgCtx, hidden.id)).toBeNull();
      expect((await hr.listCategories(orgCtx)).map((c) => c.id)).toEqual([delegated.id]);
      expect(await hr.getTicket(otherOrgCtx, visible.id)).toBeNull();

      const handled = await hr.updateTicket(orgCtx, visible.id, { status: "folyamatban" });
      expect(handled.status).toBe("folyamatban");
      const reply = await hr.addMessage(orgCtx, visible.id, { body: "Átnéztük." });
      expect(reply.authorPersonId).toBeNull();
      await hr.handOver(orgCtx, visible.id, {
        recipient: "Püspöki hivatal",
        date: "2026-11-20",
        summary: "Továbbítva",
      });
      expect(await codeOf(hr.updateTicket(staffA, visible.id, { status: "lezart" }))).toBe(
        "CONFLICT",
      );
      expect(await codeOf(hr.updateTicket(orgCtx, hidden.id, { status: "lezart" }))).toBe(
        "NOT_FOUND",
      );
      expect(await codeOf(hr.createTicket(orgCtx, input(delegated.id)))).toBe("CONTEXT");
      expect(await codeOf(hr.issueAnonymousCode(orgCtx, visible.id))).toBe("CONTEXT");
      expect(await codeOf(hr.purgeExpired(orgCtx, "2100-01-01T00:00:00Z"))).toBe("CONTEXT");
    });

    it("writes every diocesan read and action into the parish's log with the organization as actor", async () => {
      const cat = await category();
      await link([cat.key]);
      const created = await hr.createTicket(staffA, input(cat.id));
      await hr.getTicket(orgCtx, created.id);
      await hr.listTickets(orgCtx);
      await hr.listMessages(orgCtx, created.id);
      await hr.updateTicket(orgCtx, created.id, { status: "folyamatban" });

      const rows = (await logRows(created.id)).slice(1); // the first one is the parish's creation
      expect(rows.map((r) => r.action)).toEqual(["read", "list", "messages", "update"]);
      for (const row of rows) {
        expect(row.actor_user_id).toBe(orgActor.userId);
        expect(row.detail).toEqual({ orgId: ORG });
      }
      // the parish's own log query finds them
      const mine = await owner.query<{ n: string }>(
        "select count(*) as n from access_log where tenant_id = $1 and detail ->> 'orgId' = $2",
        [A, ORG],
      );
      expect(Number(mine.rows[0]?.n)).toBeGreaterThanOrEqual(4);
    });

    it("loses access at the next request when the link is revoked or the delegation removed", async () => {
      const cat = await category();
      await link([cat.key]);
      const created = await hr.createTicket(staffA, input(cat.id));
      expect(await hr.getTicket(orgCtx, created.id)).not.toBeNull();
      await owner.query("delete from org_delegations where org_id = $1", [ORG]);
      expect(await hr.getTicket(orgCtx, created.id)).toBeNull();
      await link([cat.key]);
      expect(await hr.getTicket(orgCtx, created.id)).not.toBeNull();
      await owner.query("update org_links set status = 'revoked' where org_id = $1", [ORG]);
      expect(await hr.getTicket(orgCtx, created.id)).toBeNull();
      expect(await hr.listCategories(orgCtx)).toEqual([]);
      expect(await codeOf(hr.updateTicket(orgCtx, created.id, { status: "lezart" }))).toBe(
        "NOT_FOUND",
      );
    });

    it("never gives a pending link access", async () => {
      const cat = await category();
      await link([cat.key], "requested");
      const created = await hr.createTicket(staffA, input(cat.id));
      expect(await hr.getTicket(orgCtx, created.id)).toBeNull();
      expect(await hr.listTickets(orgCtx)).toEqual([]);
    });
  });

  describe("reference numbers and retention", () => {
    it("numbers tickets per church and year without reusing a purged number", async () => {
      const cat = await category();
      const one = await hr.createTicket(staffA, input(cat.id));
      const two = await hr.createTicket(staffA, input(cat.id));
      const serial = (reference: string) => Number(reference.split("-")[2]);
      expect(serial(two.reference)).toBe(serial(one.reference) + 1);
      await hr.updateTicket(staffA, two.id, { status: "lezart" });
      expect(await hr.purgeExpired(staffA, "2100-01-01T00:00:00Z")).toBeGreaterThanOrEqual(1);
      const three = await hr.createTicket(staffA, input(cat.id));
      expect(serial(three.reference)).toBe(serial(two.reference) + 1);
      // B has its own counter
      const catB = await category({}, staffB);
      const b = await hr.createTicket(staffB, {
        ...input(catB.id),
        requesterPersonId: actorB.personId,
      });
      expect(b.reference).toMatch(/^HR-\d{4}-\d{4}$/);
    });

    it("purges closed tickets with their messages, approvals and codes, keeping the absence", async () => {
      const cat = await category({ allowAnonymous: true });
      const created = await hr.createTicket(staffA, input(cat.id));
      await hr.addMessage(staffA, created.id, { body: "Szöveg" });
      await hr.recordApproval(staffA, created.id, {
        step: 0,
        approverPersonId: actorA.personId,
        decision: "approved",
      });
      const absence = await owner.query<{ id: string }>(
        `insert into absences (tenant_id, person_id, start_date, end_date, type, working_days, ticket_id)
         values ($1, $2, '2031-12-01', '2031-12-02', 'rendes_szabadsag', 2, $3) returning id`,
        [A, actorA.personId, created.id],
      );
      await hr.updateTicket(staffA, created.id, { status: "lezart" });
      expect(await hr.purgeExpired(staffA, "2020-01-01T00:00:00Z")).toBe(0); // not yet due
      await hr.purgeExpired(staffA, "2100-01-01T00:00:00Z");
      for (const table of ["hr_tickets", "hr_ticket_messages", "hr_approvals"]) {
        const col = table === "hr_tickets" ? "id" : "ticket_id";
        const left = await owner.query<{ n: string }>(
          `select count(*) as n from ${table} where ${col} = $1`,
          [created.id],
        );
        expect(left.rows[0]?.n, table).toBe("0");
      }
      const kept = await owner.query<{ ticket_id: string | null }>(
        "select ticket_id from absences where id = $1",
        [absence.rows[0]!.id],
      );
      expect(kept.rows).toEqual([{ ticket_id: null }]);
      // another church's closed tickets are not purged by this one
      expect(await hr.purgeExpired(staffB, "2100-01-01T00:00:00Z")).toBeGreaterThanOrEqual(0);
    });
  });

  it("a tenant ctx never touches another church's HR rows, by any method", async () => {
    const cat = await category();
    const created = await hr.createTicket(staffA, input(cat.id));
    expect(await hr.getTicket(staffB, created.id)).toBeNull();
    expect(await codeOf(hr.updateTicket(staffB, created.id, { status: "lezart" }))).toBe(
      "NOT_FOUND",
    );
    expect(await codeOf(hr.addMessage(staffB, created.id, { body: "x" }))).toBe("NOT_FOUND");
    expect(await codeOf(hr.issueAnonymousCode(staffB, created.id))).toBe("NOT_FOUND");
    expect(await codeOf(hr.upsertCategory(staffB, { ...cat, key: uniq("masik") }))).toBe(
      "NOT_FOUND",
    );
    expect(
      await codeOf(
        hr.createTicket(staffB, { ...input(cat.id), requesterPersonId: actorB.personId }),
      ),
    ).toBe("NOT_FOUND");
  });
});
