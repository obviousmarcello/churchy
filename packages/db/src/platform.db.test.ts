/**
 * Platform role `churchy_platform` (0025_platform_role, SDD §4.2): `pnpm --filter @churchy/db test`
 * with TEST_DATABASE_URL (disposable database; skipped without it, refuses staging/production).
 *
 * Connects as the platform role (`-c role=churchy_platform`) and proves what it can do — read the
 * platform tables and the host-lookup columns of `domains`, create a church in one transaction —
 * and what it cannot: read any tenant table, update or delete anything, add rows to an existing
 * church, or create anything but a free, unlaunched tenant. Also that `churchy_app` and
 * `churchy_music` still cannot read platform tables and that no SECURITY DEFINER function exists
 * besides the two music ones.
 */
import { createCipheriv, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEMO_ORG_ID, DEMO_TENANT_IDS } from "@churchy/data-mock";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createPool } from "./client";
import { UnsafePlatformRoleError, assertPlatformRole } from "./platform";
import { migrateUp } from "./migrate";
import { APP_ROLE, MUSIC_ROLE, PLATFORM_ROLE, rlsViolations } from "./rls";
import { seedDemo, type SeedEncryptor } from "./seed/demo";
import { seedPlans } from "./seed/plans";
import { demoUuid } from "./seed/ids";
import { PLATFORM_ROLE_ACCESS, tablesWithScope } from "./table-scopes";

const url = process.env.TEST_DATABASE_URL;
const unsafeEnv = ["staging", "production"].includes(process.env.APP_ENV ?? "");
const AUTH_STUB = fileURLToPath(new URL("../sql/supabase-auth-stub.sql", import.meta.url));
const NOW = new Date("2026-11-18T10:00:00+01:00");
const A = demoUuid(DEMO_TENANT_IDS.catholic);
const B = demoUuid(DEMO_TENANT_IDS.reformed);
const DENIED = { code: "42501" };

const TENANT_OWNED = [...tablesWithScope("tenant"), ...tablesWithScope("catalog")].sort();

function testEncryptor(): SeedEncryptor {
  const key = randomBytes(32);
  return {
    encrypt(_tenantId, plaintext) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), body]);
    },
  };
}

describe.skipIf(!url || unsafeEnv)("platform role churchy_platform (TEST_DATABASE_URL)", () => {
  let owner: pg.Pool;
  let platform: pg.Pool;
  let app: pg.Pool;
  let music: pg.Pool;
  const created: string[] = [];
  const users: string[] = [];

  const ownerRows = async <T extends pg.QueryResultRow>(text: string, values?: unknown[]) =>
    (await owner.query<T>(text, values)).rows;

  /** One statement as `pool`'s role in a rolled-back transaction: the result or the DB error. */
  async function attempt(pool: pg.Pool, text: string, values?: unknown[]) {
    const c = await pool.connect();
    try {
      await c.query("begin");
      try {
        const res = await c.query(text, values);
        return { rowCount: res.rowCount, rows: res.rows as pg.QueryResultRow[] };
      } catch (error) {
        return { code: (error as { code?: string }).code ?? "" };
      }
    } finally {
      await c.query("rollback").catch(() => undefined);
      c.release();
    }
  }

  async function newUser(): Promise<string> {
    const id = randomUUID();
    await owner.query("insert into auth.users (id, email) values ($1, $2)", [
      id,
      `${id}@example.test`,
    ]);
    users.push(id);
    return id;
  }

  /** The bootstrap of a church, as `apps/web/server/platform-db` runs it (one transaction). */
  async function bootstrap(c: pg.PoolClient, slug: string, userId: string, plan = "ingyenes") {
    const tenantId = randomUUID();
    await c.query(
      `insert into tenants (id, slug, name, denomination, plan_key) values ($1, $2, 'Próba plébánia', 'rk', $3)`,
      [tenantId, slug, plan],
    );
    await c.query(
      `insert into profiles (id, email, name) values ($1, $2, 'Próba Péter') on conflict (id) do nothing`,
      [userId, `${userId}@example.test`],
    );
    await c.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [
      tenantId,
      userId,
    ]);
    await c.query(
      `insert into people (tenant_id, user_id, family_name, given_name) values ($1, $2, 'Próba', 'Péter')`,
      [tenantId, userId],
    );
    await c.query(
      `insert into audit_log (tenant_id, actor_user_id, action, entity, entity_id) values ($1, $2, 'tenant.create', 'tenant', $3)`,
      [tenantId, userId, tenantId],
    );
    return tenantId;
  }

  beforeAll(async () => {
    owner = createPool(url);
    await owner.query(readFileSync(AUTH_STUB, "utf8"));
    await migrateUp(owner);
    await seedDemo(createDb(owner), { now: NOW, encryptor: testEncryptor(), appEnv: "test" });
    const pool = (role: string) =>
      new pg.Pool({ connectionString: url, max: 2, options: `-c role=${role}` });
    platform = pool(PLATFORM_ROLE);
    app = pool(APP_ROLE);
    music = pool(MUSIC_ROLE);
  });

  afterAll(async () => {
    for (const id of created) await owner?.query("delete from tenants where id = $1", [id]);
    for (const id of users) {
      await owner?.query("delete from profiles where id = $1", [id]);
      await owner?.query("delete from auth.users where id = $1", [id]);
    }
    await owner?.query(
      "delete from audit_log where action = 'tenant.create' and entity = 'tenant'",
    );
    await platform?.end();
    await app?.end();
    await music?.end();
    await owner?.end();
  });

  it("is NOLOGIN, NOINHERIT, no superuser, no BYPASSRLS, and owns/inherits no table owner", async () => {
    const [role] = await ownerRows(
      `select rolsuper, rolbypassrls, rolcanlogin, rolinherit, rolcreaterole, rolcreatedb
       from pg_roles where rolname = $1`,
      [PLATFORM_ROLE],
    );
    expect(role).toEqual({
      rolsuper: false,
      rolbypassrls: false,
      rolcanlogin: false,
      rolinherit: false,
      rolcreaterole: false,
      rolcreatedb: false,
    });
    const member = await ownerRows(
      `select distinct pg_get_userbyid(c.relowner) as o, pg_has_role($1, c.relowner, 'MEMBER') as m
       from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'`,
      [PLATFORM_ROLE],
    );
    for (const r of member) expect(r.m, String(r.o)).toBe(false);
  });

  it("the live grants and policies are exactly PLATFORM_ROLE_ACCESS (catalog check)", async () => {
    expect(await rlsViolations(owner)).toEqual([]);
  });

  it("the catalog check catches an extra grant to the platform role", async () => {
    const c = await owner.connect();
    try {
      await c.query("begin");
      await c.query(`grant update on tenants to ${PLATFORM_ROLE}`);
      await c.query(`grant select on people to ${PLATFORM_ROLE}`);
      await c.query(
        `create policy platform_extra on people for select to ${PLATFORM_ROLE} using (true)`,
      );
      const v = await rlsViolations(c);
      expect(v).toEqual(
        expect.arrayContaining([
          "tenants: churchy_platform holds table privilege UPDATE",
          "people: churchy_platform holds table privilege SELECT",
          "people: unexpected policy platform_extra for churchy_platform",
        ]),
      );
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  describe("reads", () => {
    it("reads the platform tables it is granted", async () => {
      for (const [table, access] of Object.entries(PLATFORM_ROLE_ACCESS)) {
        if (access.select !== true) continue;
        const res = await attempt(platform, `select count(*) as n from "${table}"`);
        expect(res, table).not.toHaveProperty("code");
      }
      const tenants = await attempt(platform, "select slug, plan_key from tenants");
      expect((tenants as { rows: unknown[] }).rows.length).toBeGreaterThanOrEqual(3);
      const plans = await attempt(platform, "select key, entitlements from plans");
      expect((plans as { rows: unknown[] }).rows.length).toBeGreaterThan(0);
    });

    it("resolves hosts through the host-lookup columns of domains", async () => {
      const own = await ownerRows<{ n: string }>("select count(*) as n from domains");
      const res = await attempt(
        platform,
        "select hostname, tenant_id, is_primary, verified_at, tls_status from domains",
      );
      expect((res as { rows: unknown[] }).rows).toHaveLength(Number(own[0]?.n));
      expect(Number(own[0]?.n)).toBeGreaterThan(0);
    });

    it("cannot read any other column of domains", async () => {
      expect(await attempt(platform, "select * from domains")).toMatchObject(DENIED);
      expect(await attempt(platform, "select id from domains")).toMatchObject(DENIED);
      expect(
        await attempt(platform, "select count(*) from domains where id is not null"),
      ).toMatchObject(DENIED);
    });

    it("cannot select a tenant or catalog table (grant false, no column grant, query denied)", async () => {
      for (const table of TENANT_OWNED) {
        const [p] = await ownerRows<{ t: boolean; c: boolean }>(
          `select has_table_privilege($1, $2::regclass, 'SELECT') as t,
                  has_any_column_privilege($1, $2::regclass, 'SELECT') as c`,
          [PLATFORM_ROLE, `public."${table}"`],
        );
        // domains: hostname lookup; memberships: a signed-in user's church (0032).
        if (table === "domains" || table === "memberships") {
          expect(p, table).toEqual({ t: false, c: true });
          continue;
        }
        // org_links, org_delegations: the declared organization's rows only (0036, policy platform_read).
        if (table === "org_links" || table === "org_delegations") {
          expect(p, table).toEqual({ t: true, c: true });
          continue;
        }
        expect(p, table).toEqual({ t: false, c: false });
        expect(await attempt(platform, `select 1 from "${table}" limit 1`), table).toMatchObject(
          DENIED,
        );
      }
    });

    it("has no privilege at all on the platform tables it is not granted", async () => {
      for (const table of tablesWithScope("platform")) {
        if (table in PLATFORM_ROLE_ACCESS) continue;
        expect(await attempt(platform, `select 1 from "${table}" limit 1`), table).toMatchObject(
          DENIED,
        );
        expect(
          await attempt(platform, `insert into "${table}" default values`),
          table,
        ).toMatchObject(DENIED);
      }
    });

    it("cannot read audit_log although it inserts into it", async () => {
      expect(await attempt(platform, "select 1 from audit_log")).toMatchObject(DENIED);
    });
  });

  describe("church creation", () => {
    it("creates a church in one transaction", async () => {
      const userId = await newUser();
      const c = await platform.connect();
      let tenantId: string;
      try {
        await c.query("begin");
        tenantId = await bootstrap(c, `proba-${userId.slice(0, 8)}`, userId);
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      } finally {
        c.release();
      }
      created.push(tenantId);
      const [row] = await ownerRows<Record<string, string>>(
        `select (select count(*) from tenants where id = $1) as tenants,
                (select count(*) from memberships where tenant_id = $1 and role = 'owner') as memberships,
                (select count(*) from people where tenant_id = $1) as people,
                (select count(*) from audit_log where tenant_id = $1) as audit`,
        [tenantId],
      );
      expect(row).toEqual({
        tenants: "1",
        memberships: "1",
        people: "1",
        audit: "1",
      });
    });

    it("a failed step rolls the whole bootstrap back", async () => {
      const userId = await newUser();
      const c = await platform.connect();
      const slug = `rollback-${userId.slice(0, 8)}`;
      try {
        await c.query("begin");
        await bootstrap(c, slug, userId);
        await expect(
          c.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [
            randomUUID(),
            userId,
          ]),
        ).rejects.toMatchObject(DENIED);
      } finally {
        await c.query("rollback");
        c.release();
      }
      expect(await ownerRows("select 1 from tenants where slug = $1", [slug])).toHaveLength(0);
    });

    it("a duplicate slug is a unique violation the caller can map", async () => {
      const res = await attempt(
        platform,
        `insert into tenants (slug, name, denomination) select slug, 'Másik', 'rk' from tenants limit 1`,
      );
      expect(res).toMatchObject({ code: "23505" });
    });

    it("only a free, active, unlaunched tenant without workspace or organization", async () => {
      const base = (extra: string, value: string) =>
        attempt(
          platform,
          `insert into tenants (slug, name, denomination, ${extra}) values ('x-${randomUUID().slice(0, 8)}', 'X', 'rk', ${value})`,
        );
      expect(await base("plan_key", "'teljes'")).toMatchObject(DENIED);
      expect(await base("ws_tier", "'s50'")).toMatchObject(DENIED);
      expect(await base("launched_at", "now()")).toMatchObject(DENIED);
      expect(await base("status", "'suspended'")).toMatchObject(DENIED);
      expect(await base("organization_id", "(select id from organizations limit 1)")).toMatchObject(
        DENIED,
      );
    });

    it("cannot add owners or people to an existing church, and sees no billing row without a context", async () => {
      const userId = await newUser();
      await owner.query(
        `insert into profiles (id, email, name) values ($1, $2, 'Próba Anna') on conflict (id) do nothing`,
        [userId, `${userId}@example.test`],
      );
      expect(
        await attempt(
          platform,
          `insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`,
          [A, userId],
        ),
      ).toMatchObject(DENIED);
      expect(
        await attempt(
          platform,
          `insert into people (tenant_id, user_id, family_name, given_name) values ($1, $2, 'Próba', 'Anna')`,
          [A, userId],
        ),
      ).toMatchObject(DENIED);
      // 0030: billing rows exist for the platform role only inside a declared context.
      for (const table of ["billing_accounts", "subscriptions", "invoices"]) {
        const res = await attempt(platform, `select count(*) as n from ${table}`);
        expect((res as unknown as { rows: { n: string }[] }).rows[0]?.n, table).toBe("0");
      }
      expect(
        await attempt(
          platform,
          `insert into billing_accounts (owner_type, owner_id, name, address, email, payment_method)
           values ('tenant', $1, 'X', '{}', 'x@example.test', 'card')`,
          [A],
        ),
      ).toMatchObject(DENIED);
    });

    it("a tenant older than ten minutes is closed to the seeding inserts", async () => {
      const userId = await newUser();
      const c = await platform.connect();
      let tenantId = "";
      try {
        await c.query("begin");
        tenantId = await bootstrap(c, `alt-${userId.slice(0, 8)}`, userId);
        await c.query("commit");
      } finally {
        c.release();
      }
      created.push(tenantId);
      await owner.query("update tenants set created_at = now() - interval '1 hour' where id = $1", [
        tenantId,
      ]);
      expect(
        await attempt(
          platform,
          `insert into people (tenant_id, user_id, family_name, given_name) values ($1, $2, 'A', 'B')`,
          [tenantId, userId],
        ),
      ).toMatchObject(DENIED);
    });

    it("a membership other than owner is refused", async () => {
      const userId = await newUser();
      const c = await platform.connect();
      try {
        await c.query("begin");
        const tenantId = await bootstrap(c, `role-${userId.slice(0, 8)}`, userId);
        const other = await newUser();
        await c.query(
          `insert into profiles (id, email, name) values ($1, $2, 'Más') on conflict (id) do nothing`,
          [other, `${other}@example.test`],
        );
        await expect(
          c.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'admin')`, [
            tenantId,
            other,
          ]),
        ).rejects.toMatchObject(DENIED);
      } finally {
        await c.query("rollback");
        c.release();
      }
    });
  });

  describe("no updates, no deletes, no church data", () => {
    it("cannot delete tenants or profiles, update profiles, people or domains, or truncate", async () => {
      for (const sql of [
        "delete from tenants",
        "update profiles set name = 'x'",
        "delete from profiles",
        "delete from memberships",
        "update people set active = false",
        "delete from audit_log",
        "update audit_log set action = 'x'",
        "update domains set hostname = 'x'",
        "delete from domains",
        "truncate tenants cascade",
      ]) {
        expect(await attempt(platform, sql), sql).toMatchObject(DENIED);
      }
    });

    it("an update of tenants without a declared context touches no row", async () => {
      const res = await attempt(platform, "update tenants set name = 'x'");
      expect(res).toMatchObject({ rowCount: 0 });
    });

    it("cannot read church data through the foreign-key joins it can run", async () => {
      expect(
        await attempt(
          platform,
          "select d.hostname, p.family_name from domains d join people p on p.tenant_id = d.tenant_id",
        ),
      ).toMatchObject(DENIED);
    });

    it("cannot set a tenant context to read data (policies do not name it)", async () => {
      const c = await platform.connect();
      try {
        await c.query("begin");
        await c.query("select set_config('app.tenant_id', $1, true)", [A]);
        await c.query("savepoint s");
        await expect(c.query("select 1 from events limit 1")).rejects.toMatchObject(DENIED);
        await c.query("rollback to savepoint s");
        await expect(c.query("select 1 from people limit 1")).rejects.toMatchObject(DENIED);
      } finally {
        await c.query("rollback");
        c.release();
      }
    });
  });

  describe("declared-context writes (0030_platform_tenant_billing)", () => {
    type Outcome = { rowCount: number | null; rows: pg.QueryResultRow[] } | { code: string };

    /**
     * Runs `fn` as the platform role in a rolled-back transaction whose context is set the way the
     * adapter base sets it (`app.tenant_id` / `app.org_id`); `q` keeps going after an error.
     */
    async function inContext(
      ctx: { tenant?: string; org?: string },
      fn: (q: (text: string, values?: unknown[]) => Promise<Outcome>) => Promise<void>,
    ) {
      const c = await platform.connect();
      try {
        await c.query("begin");
        await c.query(
          "select set_config('app.tenant_id', $1, true), set_config('app.org_id', $2, true)",
          [ctx.tenant ?? "", ctx.org ?? ""],
        );
        await fn(async (text, values) => {
          await c.query("savepoint s");
          try {
            const res = await c.query(text, values);
            await c.query("release savepoint s");
            return { rowCount: res.rowCount, rows: res.rows as pg.QueryResultRow[] };
          } catch (error) {
            await c.query("rollback to savepoint s");
            return { code: (error as { code?: string }).code ?? "" };
          }
        });
      } finally {
        await c.query("rollback").catch(() => undefined);
        c.release();
      }
    }

    const rowsOf = (o: Outcome) => (o as { rows: pg.QueryResultRow[] }).rows;

    const accounts: string[] = [];
    /** A tenant's billing account, created as the owner (the demo seed only has the diocese's). */
    async function accountFor(tenantId: string): Promise<string> {
      const [row] = await ownerRows<{ id: string }>(
        `insert into billing_accounts (owner_type, owner_id, name, address, email, payment_method)
         values ('tenant', $1, 'Próba számlázás', '{}', 'szamla@example.test', 'transfer') returning id`,
        [tenantId],
      );
      accounts.push(row!.id);
      return row!.id;
    }
    afterAll(async () => {
      for (const id of accounts)
        await owner?.query("delete from billing_accounts where id = $1", [id]);
    });

    it("updates the declared tenant's settings, plan and tier — and only that row", async () => {
      await inContext({ tenant: A }, async (q) => {
        expect(
          await q(
            `update tenants set name = name, site_config = '{"modules":{"news":true}}'::jsonb,
                    plan_key = 'teljes', ws_tier = 's50', status = 'active', denomination = denomination,
                    launched_at = launched_at, updated_at = now()
             where id = $1`,
            [A],
          ),
        ).toMatchObject({ rowCount: 1 });
        expect(await q("update tenants set name = 'x' where id = $1", [B])).toMatchObject({
          rowCount: 0,
        });
        // an unfiltered update still reaches the declared tenant only
        expect(await q("update tenants set name = name")).toMatchObject({ rowCount: 1 });
        const seen = await q("select id from tenants where site_config ? 'modules' and id = $1", [
          A,
        ]);
        expect(rowsOf(seen)).toHaveLength(1);
      });
    });

    it("cannot change slug, organization, id or created_at, nor delete", async () => {
      await inContext({ tenant: A }, async (q) => {
        for (const sql of [
          "update tenants set slug = 'masik' where id = $1",
          "update tenants set organization_id = null where id = $1",
          "update tenants set created_at = now() where id = $1",
          "update tenants set id = gen_random_uuid() where id = $1",
          "delete from tenants where id = $1",
        ]) {
          expect(await q(sql, [A]), sql).toMatchObject(DENIED);
        }
      });
    });

    it("an organization context, no context or both settings together update nothing", async () => {
      await inContext({ org: demoUuid(DEMO_ORG_ID) }, async (q) => {
        expect(await q("update tenants set name = name")).toMatchObject({ rowCount: 0 });
      });
      await inContext({}, async (q) => {
        expect(await q("update tenants set name = name")).toMatchObject({ rowCount: 0 });
      });
      await inContext({ tenant: A, org: demoUuid(DEMO_ORG_ID) }, async (q) => {
        expect(await q("update tenants set name = name")).toMatchObject(DENIED);
        expect(await q("select count(*) from billing_accounts")).toMatchObject(DENIED);
      });
    });

    it("sees and writes only the declared tenant's billing account, subscriptions and invoices", async () => {
      const mine = { id: await accountFor(A) };
      await owner.query(
        `insert into subscriptions (billing_account_id, plan_key, tenant_id, period, status, current_period_end)
         values ($1, 'teljes', $2, 'monthly', 'active', now() + interval '30 days')`,
        [mine.id, A],
      );
      const [others] = await ownerRows<{ n: string }>(
        "select count(*) as n from billing_accounts where not (owner_type = 'tenant' and owner_id = $1)",
        [A],
      );
      expect(Number(others?.n)).toBeGreaterThan(0);
      await inContext({ tenant: A }, async (q) => {
        const accounts = rowsOf(await q("select id, owner_type, owner_id from billing_accounts"));
        expect(accounts.length).toBeGreaterThan(0);
        for (const row of accounts)
          expect(row).toMatchObject({ owner_type: "tenant", owner_id: A });
        for (const sub of rowsOf(await q("select billing_account_id from subscriptions"))) {
          expect(accounts.map((a) => a.id)).toContain(sub.billing_account_id);
        }
        for (const inv of rowsOf(await q("select billing_account_id from invoices"))) {
          expect(accounts.map((a) => a.id)).toContain(inv.billing_account_id);
        }
        // never the Barion token reference
        expect(await q("select barion_token_ref from billing_accounts")).toMatchObject(DENIED);
        expect(await q("select * from billing_accounts")).toMatchObject(DENIED);
        // own account: update; another owner's: invisible; moving it to another owner: no grant
        expect(
          await q("update billing_accounts set name = name where id = $1", [mine?.id]),
        ).toMatchObject({
          rowCount: 1,
        });
        expect(
          await q("update billing_accounts set owner_id = $2 where id = $1", [mine?.id, B]),
        ).toMatchObject(DENIED);
        expect(
          await q("update billing_accounts set name = 'x' where owner_id <> $1", [A]),
        ).toMatchObject({ rowCount: 0 });
        // an account for another church or for an organization is refused by the policy
        const insert = (type: string, owner: string) =>
          q(
            `insert into billing_accounts (owner_type, owner_id, name, address, email, payment_method)
             values ($1, $2, 'X', '{}', 'x@example.test', 'card')`,
            [type, owner],
          );
        expect(await insert("tenant", B)).toMatchObject(DENIED);
        expect(await insert("organization", demoUuid(DEMO_ORG_ID))).toMatchObject(DENIED);
        expect(await insert("tenant", A)).toMatchObject({ rowCount: 1 });
      });
    });

    it("subscriptions: update plan/status/period of the own account only; no delete, no foreign church or deal", async () => {
      const account = { id: await accountFor(A) };
      const insert =
        (tenant: string | null, deal: string | null) =>
        (q: (t: string, v?: unknown[]) => Promise<Outcome>) =>
          q(
            `insert into subscriptions (billing_account_id, plan_key, tenant_id, quantity, period, status, current_period_end, deal_id)
           values ($1, 'teljes', $2, 1, 'monthly', 'active', now() + interval '30 days', $3)`,
            [account?.id, tenant, deal],
          );
      await inContext({ tenant: A }, async (q) => {
        expect(await insert(A, null)(q)).toMatchObject({ rowCount: 1 });
        expect(await insert(null, null)(q)).toMatchObject({ rowCount: 1 });
        expect(await insert(B, null)(q)).toMatchObject(DENIED);
        expect(
          await insert(
            A,
            (await ownerRows<{ id: string }>("select id from deals limit 1"))[0]?.id ?? null,
          )(q),
        ).toMatchObject(DENIED);
        expect(
          await q("update subscriptions set plan_key = 'ingyenes', status = 'cancelled'"),
        ).toMatchObject({
          rowCount: expect.any(Number),
        });
        expect(
          await q("update subscriptions set billing_account_id = billing_account_id"),
        ).toMatchObject(DENIED);
        expect(await q("update subscriptions set tenant_id = $1", [B])).toMatchObject(DENIED);
        expect(await q("delete from subscriptions")).toMatchObject(DENIED);
      });
      // a church that has no account of its own cannot attach a subscription to A's
      await inContext({ tenant: B }, async (q) => {
        expect(await insert(B, null)(q)).toMatchObject(DENIED);
        expect(
          await q("update subscriptions set status = 'cancelled' where billing_account_id = $1", [
            account?.id,
          ]),
        ).toMatchObject({
          rowCount: 0,
        });
      });
    });

    it("an organization context reaches organization accounts only", async () => {
      const [org] = await ownerRows<{ owner_id: string }>(
        "select owner_id from billing_accounts where owner_type = 'organization' limit 1",
      );
      expect(org, "the demo seed has an organization billing account").toBeDefined();
      await inContext({ org: org?.owner_id }, async (q) => {
        const accounts = rowsOf(await q("select owner_type, owner_id from billing_accounts"));
        expect(accounts.length).toBeGreaterThan(0);
        for (const row of accounts) {
          expect(row).toMatchObject({ owner_type: "organization", owner_id: org?.owner_id });
        }
      });
    });
  });

  describe("the other roles", () => {
    it("churchy_app and churchy_music still cannot read or write platform tables", async () => {
      for (const table of tablesWithScope("platform")) {
        expect(await attempt(app, `select 1 from "${table}" limit 1`), table).toMatchObject(DENIED);
        expect(await attempt(music, `select 1 from "${table}" limit 1`), table).toMatchObject(
          DENIED,
        );
        const [p] = await ownerRows<{ a: boolean; m: boolean }>(
          `select has_any_column_privilege($1, $3::regclass, 'SELECT, INSERT, UPDATE') as a,
                  has_any_column_privilege($2, $3::regclass, 'SELECT, INSERT, UPDATE') as m`,
          [APP_ROLE, MUSIC_ROLE, `public."${table}"`],
        );
        expect(p, table).toEqual({ a: false, m: false });
      }
    });

    it("churchy_app and churchy_music cannot reach the platform-only columns of domains' policy", async () => {
      // domains is a tenant table for churchy_app: without a tenant context it yields no rows.
      const res = await attempt(app, "select count(*) as n from domains");
      expect((res as unknown as { rows: { n: string }[] }).rows[0]?.n).toBe("0");
      expect(await attempt(music, "select 1 from domains")).toMatchObject(DENIED);
    });
  });

  it("assertPlatformRole accepts the platform role and refuses the owner and the app role", async () => {
    await expect(assertPlatformRole(platform)).resolves.toBeUndefined();
    await expect(assertPlatformRole(owner)).rejects.toBeInstanceOf(UnsafePlatformRoleError);
    await expect(assertPlatformRole(app)).rejects.toBeInstanceOf(UnsafePlatformRoleError);
  });

  describe("site builder (0027_site_builder)", () => {
    const SEED = [
      "media",
      "locations",
      "schedule_periods",
      "service_rules",
      "announcements",
      "posts",
      "pages",
    ];

    /** The inserts of applying a draft to a fresh church, as the platform role. */
    async function seedContent(c: pg.PoolClient, t: string) {
      const period = randomUUID();
      const location = randomUUID();
      await c.query(
        `insert into media (tenant_id, kind, filename, mime_type, storage_key, bytes) values ($1, 'image', 'a.jpg', 'image/jpeg', 'k', 10)`,
        [t],
      );
      await c.query(
        `insert into locations (id, tenant_id, name, slug, kind, accessibility) values ($1, $2, 'T', 't', 'templom', '{}')`,
        [location, t],
      );
      await c.query(
        `insert into schedule_periods (id, tenant_id, name) values ($1, $2, 'Normál')`,
        [period, t],
      );
      await c.query(
        `insert into service_rules (tenant_id, period_id, location_id, weekday, time, service_type) values ($1, $2, $3, 7, '10:00', 'szentmise')`,
        [t, period, location],
      );
      await c.query(
        `insert into announcements (tenant_id, week_sunday, body) values ($1, '2026-11-29', '{"type":"doc","content":[]}')`,
        [t],
      );
      await c.query(
        `insert into posts (tenant_id, slug, title, body) values ($1, 'p', 'P', '{"type":"doc","content":[]}')`,
        [t],
      );
      await c.query(`insert into pages (tenant_id, slug, title) values ($1, 'rolunk', 'Rólunk')`, [
        t,
      ]);
    }

    it("seeds a fresh church with a drafted site, insert-only", async () => {
      const userId = await newUser();
      const c = await platform.connect();
      let tenantId: string;
      try {
        await c.query("begin");
        tenantId = await bootstrap(c, `draft-${userId.slice(0, 8)}`, userId);
        await seedContent(c, tenantId);
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      } finally {
        c.release();
      }
      created.push(tenantId);
      for (const t of SEED) {
        const [row] = await ownerRows<{ n: string }>(
          `select count(*) as n from ${t} where tenant_id = $1`,
          [tenantId],
        );
        expect(row?.n, t).toBe("1");
      }
      // it can neither read nor change nor delete what it wrote
      for (const t of SEED) {
        expect(await attempt(platform, `select 1 from ${t} limit 1`), t).toMatchObject(DENIED);
        expect(await attempt(platform, `update ${t} set tenant_id = tenant_id`), t).toMatchObject(
          DENIED,
        );
        expect(await attempt(platform, `delete from ${t}`), t).toMatchObject(DENIED);
      }
    });

    it("cannot add content to an older, a launched or another church", async () => {
      const userId = await newUser();
      const old = await bootstrapAs(userId, "old");
      await owner.query(
        "update tenants set created_at = now() - interval '11 minutes' where id = $1",
        [old],
      );
      const launched = await bootstrapAs(await newUser(), "launched");
      await owner.query("update tenants set launched_at = now() where id = $1", [launched]);
      for (const target of [old, launched, A]) {
        for (const t of SEED) {
          const c = await platform.connect();
          try {
            await c.query("begin");
            await c.query("savepoint s");
            let denied: unknown = null;
            try {
              await seedContentOne(c, t, target);
            } catch (error) {
              denied = { code: (error as { code?: string }).code };
            }
            expect(denied, `${t} -> ${target}`).toMatchObject(DENIED);
          } finally {
            await c.query("rollback").catch(() => undefined);
            c.release();
          }
        }
      }
    });

    it("site_drafts: the platform role has full access, nobody else any", async () => {
      const userId = await newUser();
      await owner.query(
        "insert into profiles (id, email, name) values ($1, $2, 'Op') on conflict (id) do nothing",
        [userId, `${userId}@example.test`],
      );
      const c = await platform.connect();
      let id: string;
      try {
        const ins = await c.query<{ id: string }>(
          `insert into site_drafts (created_by, source_url, draft, expires_at) values ($1, 'https://x.example.hu/', '{}', now() + interval '1 day') returning id`,
          [userId],
        );
        id = ins.rows[0]!.id;
        expect((await c.query("select 1 from site_drafts where id = $1", [id])).rowCount).toBe(1);
        await c.query("update site_drafts set status = 'applied' where id = $1", [id]);
        expect((await c.query("delete from site_drafts where id = $1", [id])).rowCount).toBe(1);
      } finally {
        c.release();
      }
      for (const [name, pool] of [
        ["app", app],
        ["music", music],
      ] as const) {
        expect(await attempt(pool, "select 1 from site_drafts"), name).toMatchObject(DENIED);
        expect(await attempt(pool, "insert into site_drafts default values"), name).toMatchObject(
          DENIED,
        );
      }
      expect(
        await attempt(
          platform,
          "insert into site_drafts (created_by, source_url, status, draft, expires_at) values ($1, 'u', 'bogus', '{}', now())",
          [userId],
        ),
      ).toMatchObject({ code: "23514" });
      await owner.query("delete from profiles where id = $1", [userId]);
    });

    async function bootstrapAs(userId: string, tag: string): Promise<string> {
      const c = await platform.connect();
      try {
        await c.query("begin");
        const id = await bootstrap(c, `${tag}-${userId.slice(0, 8)}`, userId);
        await c.query("commit");
        created.push(id);
        return id;
      } catch (error) {
        await c.query("rollback");
        throw error;
      } finally {
        c.release();
      }
    }

    async function seedContentOne(c: pg.PoolClient, table: string, t: string) {
      const stmts: Record<string, [string, unknown[]]> = {
        media: [
          `insert into media (tenant_id, kind, filename, mime_type, storage_key, bytes) values ($1, 'image', 'a.jpg', 'image/jpeg', 'k', 10)`,
          [t],
        ],
        locations: [
          `insert into locations (tenant_id, name, slug, kind, accessibility) values ($1, 'T', 'tx', 'templom', '{}')`,
          [t],
        ],
        schedule_periods: [`insert into schedule_periods (tenant_id, name) values ($1, 'N')`, [t]],
        service_rules: [
          `insert into service_rules (tenant_id, period_id, location_id, weekday, time, service_type) values ($1, gen_random_uuid(), gen_random_uuid(), 7, '10:00', 's')`,
          [t],
        ],
        announcements: [
          `insert into announcements (tenant_id, week_sunday, body) values ($1, '2026-11-29', '{"type":"doc","content":[]}')`,
          [t],
        ],
        posts: [
          `insert into posts (tenant_id, slug, title, body) values ($1, 'p', 'P', '{"type":"doc","content":[]}')`,
          [t],
        ],
        pages: [`insert into pages (tenant_id, slug, title) values ($1, 'x', 'X')`, [t]],
      };
      const [text, values] = stmts[table]!;
      await c.query(text, values);
    }
  });

  it("seedPlans upserts the six plan rows idempotently (catalog seed, placeholder prices)", async () => {
    const db = createDb(owner);
    expect(await seedPlans(db)).toBe(6);
    expect(await seedPlans(db)).toBe(6);
    const rows = await ownerRows<{ key: string; price_monthly: number; price_yearly: number }>(
      "select key, price_monthly, price_yearly from plans",
    );
    expect(rows.sort((a, b) => (a.key < b.key ? -1 : 1))).toEqual([
      { key: "ingyenes", price_monthly: 0, price_yearly: 0 },
      { key: "munkater", price_monthly: 0, price_yearly: 0 },
      { key: "teljes", price_monthly: 4990, price_yearly: 49900 },
      { key: "ws_l300", price_monthly: 34900, price_yearly: 349000 },
      { key: "ws_m150", price_monthly: 19900, price_yearly: 199000 },
      { key: "ws_s50", price_monthly: 9900, price_yearly: 99000 },
    ]);
    const [ent] = await ownerRows<{ n: number }>(
      "select (entitlements ->> 'musicResearchPerMonth')::int as n from plans where key = 'ws_m150'",
    );
    expect(ent?.n).toBe(20);
  });

  it("no SECURITY DEFINER function besides the two music ones and the auth-user profile trigger", async () => {
    const rows = await ownerRows<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.prosecdef and n.nspname in ('public', 'app') order by 1`,
    );
    expect(rows.map((r) => r.proname)).toEqual([
      "handle_new_auth_user",
      "notify_event",
      "share_song_rights",
    ]);
  });
});
