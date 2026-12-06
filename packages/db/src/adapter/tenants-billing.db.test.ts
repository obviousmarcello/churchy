/**
 * The DB `tenants` and `billing` repositories (owner decision 2026-12-06: a church's module
 * settings, plan and Munkatér tier persist in the real database) against a real, DISPOSABLE
 * Postgres (TEST_DATABASE_URL): the demo seed reads back through the adapter exactly as the mock
 * serves it, the platform connection is checked for its role, and a missing platform database is a
 * configuration error rather than a silent fallback to the app role.
 */
import { createCipheriv, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ANONYMOUS_ACTOR, type Ctx } from "@churchy/contracts";
import {
  DEMO_TENANT_IDS,
  createDemoDataset,
  createMockRepositories,
  createMockStore,
} from "@churchy/data-mock";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createPool } from "../client";
import { migrateUp } from "../migrate";
import { UnsafePlatformRoleError } from "../platform";
import { APP_ROLE, PLATFORM_ROLE } from "../rls";
import { seedDemo, type SeedEncryptor } from "../seed/demo";
import { demoUuid } from "../seed/ids";
import { UnsafeDatabaseRoleError } from "./base";
import { createDbRepositories } from "./index";

const url = process.env.TEST_DATABASE_URL;
const unsafeEnv = ["staging", "production"].includes(process.env.APP_ENV ?? "");
const AUTH_STUB = fileURLToPath(new URL("../../sql/supabase-auth-stub.sql", import.meta.url));
const NOW = new Date("2026-11-18T10:00:00+01:00");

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

const visitor = (tenantId: string): Ctx => ({ tenantId, actor: ANONYMOUS_ACTOR });

describe.skipIf(!url || unsafeEnv)("DB tenants + billing (TEST_DATABASE_URL)", () => {
  let owner: pg.Pool;
  let app: pg.Pool;
  let platform: pg.Pool;
  let repos: ReturnType<typeof createDbRepositories>;
  const dataset = createDemoDataset(NOW);
  const mock = createMockRepositories(createMockStore(dataset));

  beforeAll(async () => {
    owner = createPool(url);
    const { rows } = await owner.query<{ exists: boolean }>(
      "select to_regclass('auth.users') is not null as exists",
    );
    if (!rows[0]?.exists) await owner.query(readFileSync(AUTH_STUB, "utf8"));
    await migrateUp(owner);
    await seedDemo(createDb(owner), { now: NOW, encryptor: testEncryptor(), appEnv: "test" });
    const pool = (role: string) =>
      new pg.Pool({ connectionString: url, max: 3, options: `-c role=${role}` });
    app = pool(APP_ROLE);
    platform = pool(PLATFORM_ROLE);
    repos = createDbRepositories(createDb(app), { platform: createDb(platform) });
  });

  afterAll(async () => {
    await app?.end();
    await platform?.end();
    await owner?.end();
  });

  const demoChurches = [
    DEMO_TENANT_IDS.catholic,
    DEMO_TENANT_IDS.reformed,
    DEMO_TENANT_IDS.baptist,
  ];

  it("serves the three demo churches with the mock's plan, tier and module switches", async () => {
    for (const id of demoChurches) {
      const expected = dataset.tenants.find((t) => t.id === id);
      expect(expected, id).toBeDefined();
      const tenant = await repos.tenants.current(visitor(demoUuid(id)));
      expect(tenant, id).toMatchObject({
        slug: expected?.slug,
        name: expected?.name,
        denomination: expected?.denomination,
        status: expected?.status,
        planKey: expected?.planKey,
        wsTier: expected?.wsTier,
      });
      expect(tenant?.siteConfig.modules, id).toEqual(expected?.siteConfig.modules);
      expect(tenant?.siteConfig.workspaceModules, id).toEqual(
        expected?.siteConfig.workspaceModules,
      );
    }
  });

  it("derives the same entitlement sources as the mock for every demo church", async () => {
    for (const id of demoChurches) {
      const db = await repos.billing.getEntitlementSources(visitor(demoUuid(id)));
      const reference = await mock.billing.getEntitlementSources(visitor(id));
      expect(db.websitePlan.key, id).toBe(reference.websitePlan.key);
      expect(db.websitePlan.entitlements, id).toEqual(reference.websitePlan.entitlements);
      expect(db.workspacePlan?.key ?? null, id).toBe(reference.workspacePlan?.key ?? null);
      expect(db.deal?.planKeys ?? null, id).toEqual(reference.deal?.planKeys ?? null);
    }
  });

  it("serves the plan catalog as the mock does", async () => {
    const db = await repos.billing.listPlans(visitor(demoUuid(DEMO_TENANT_IDS.catholic)));
    const reference = await mock.billing.listPlans(visitor(DEMO_TENANT_IDS.catholic));
    expect(db.map((p) => p.key).sort()).toEqual(reference.map((p) => p.key).sort());
    for (const plan of db) {
      expect(plan).toEqual(reference.find((p) => p.key === plan.key));
    }
  });

  it("a diocesan deal covers the parish in the sources, through the shared query", async () => {
    const covered = dataset.tenants.find((t) => t.organizationId !== null);
    expect(covered, "the demo seed has a church covered by the diocesan deal").toBeDefined();
    const sources = await repos.billing.getEntitlementSources(visitor(demoUuid(covered!.id)));
    expect(sources.deal).not.toBeNull();
  });

  it("refuses a platform connection that is not the platform role", async () => {
    const asApp = createDbRepositories(createDb(app), { platform: createDb(app) });
    await expect(
      asApp.tenants.current(visitor(demoUuid(DEMO_TENANT_IDS.catholic))),
    ).rejects.toBeInstanceOf(UnsafePlatformRoleError);
    const asOwner = createDbRepositories(createDb(app), { platform: createDb(owner) });
    await expect(
      asOwner.billing.getEntitlementSources(visitor(demoUuid(DEMO_TENANT_IDS.catholic))),
    ).rejects.toBeInstanceOf(UnsafePlatformRoleError);
  });

  it("refuses the platform role as the app connection", async () => {
    const wrong = createDbRepositories(createDb(platform), { platform: createDb(platform) });
    // The platform role has no grant on tenant tables: the app repositories get "permission denied".
    await expect(
      wrong.locations.list(visitor(demoUuid(DEMO_TENANT_IDS.catholic))),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const superuser = createDbRepositories(createDb(owner), { platform: createDb(platform) });
    await expect(
      superuser.locations.list(visitor(demoUuid(DEMO_TENANT_IDS.catholic))),
    ).rejects.toBeInstanceOf(UnsafeDatabaseRoleError);
  });

  it("without a platform database the repositories fail loudly instead of using the app role", async () => {
    const none = createDbRepositories(createDb(app));
    await expect(none.tenants.current(visitor(demoUuid(DEMO_TENANT_IDS.catholic)))).rejects.toThrow(
      /DATABASE_URL_PLATFORM/,
    );
    await expect(
      none.billing.listPlans(visitor(demoUuid(DEMO_TENANT_IDS.catholic))),
    ).rejects.toThrow(/DATABASE_URL_PLATFORM/);
  });

  it("the app role itself cannot read the tenants or billing tables", async () => {
    for (const table of ["tenants", "plans", "subscriptions", "billing_accounts", "deals"]) {
      await expect(app.query(`select 1 from ${table} limit 1`), table).rejects.toMatchObject({
        code: "42501",
      });
    }
  });

  describe("edges", () => {
    const staff = (tenantId: string): Ctx => ({
      tenantId,
      actor: { userId: demoUuid("u-edge"), personId: null },
    });
    const catholic = demoUuid(DEMO_TENANT_IDS.catholic);

    it("billing shows nothing to visitors and platform contexts", async () => {
      expect(await repos.billing.getBillingAccount(visitor(catholic))).toBeNull();
      expect(await repos.billing.listSubscriptions(visitor(catholic))).toEqual([]);
      expect(await repos.billing.listInvoices(visitor(catholic))).toEqual([]);
      expect(await repos.billing.getBillingAccount({ actor: ANONYMOUS_ACTOR })).toBeNull();
      await expect(
        repos.billing.updateSubscription(staff(catholic), "nem-uuid", { status: "cancelled" }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        repos.billing.updateSubscription({ actor: staff(catholic).actor }, "x", {}),
      ).rejects.toMatchObject({ code: "CONTEXT" });
      await expect(
        repos.billing.updateSubscription(visitor(catholic), "x", {}),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("a church without a billing account cannot start a subscription", async () => {
      await expect(
        repos.billing.createSubscription(staff(catholic), {
          planKey: "teljes",
          tenantId: catholic,
          period: "monthly",
          status: "active",
          currentPeriodEnd: "2027-01-01T00:00:00+01:00",
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        repos.billing.updateSubscription(staff(catholic), demoUuid("sub-edge"), {}),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("the diocese reads its own subscriptions and an empty patch changes nothing", async () => {
      const orgCtx: Ctx = {
        orgId: demoUuid(dataset.organizations[0]!.id),
        actor: { userId: demoUuid("u-edge"), personId: null },
      };
      const subs = await repos.billing.listSubscriptions(orgCtx);
      expect(subs.length).toBeGreaterThan(0);
      const same = await repos.billing.updateSubscription(orgCtx, subs[0]!.id, {});
      expect(same).toEqual(subs[0]);
      expect((await repos.billing.listInvoices(orgCtx)).length).toBeGreaterThan(0);
    });

    it("tenants: paid or diocesan creation and tenant-context creation are refused", async () => {
      const platformCtx: Ctx = { actor: { userId: demoUuid("u-edge"), personId: null } };
      const base = { slug: "edge-proba", name: "Próba", denomination: "rk" as const };
      await expect(
        repos.tenants.create(platformCtx, { ...base, planKey: "teljes" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        repos.tenants.create(
          { orgId: demoUuid(dataset.organizations[0]!.id), actor: platformCtx.actor },
          base,
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(repos.tenants.create(staff(catholic), base)).rejects.toMatchObject({
        code: "CONTEXT",
      });
    });

    it("tenants: empty patches return the stored row; unknown host names resolve to nothing", async () => {
      const before = await repos.tenants.current(staff(catholic));
      expect(await repos.tenants.update(staff(catholic), {})).toMatchObject({ id: catholic });
      expect((await repos.tenants.current(staff(catholic)))?.name).toBe(before?.name);
      const platformCtx: Ctx = { actor: staff(catholic).actor };
      expect(await repos.tenants.findByHostname(platformCtx, "nincs.example.test")).toBeNull();
      expect(await repos.tenants.findBySlug(platformCtx, "nincs-ilyen")).toBeNull();
      expect(Array.isArray(await repos.tenants.listDomains(staff(catholic)))).toBe(true);
    });
  });
});
