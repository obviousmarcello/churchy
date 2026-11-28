// @vitest-environment node
/**
 * The public site builder's tables against a real, DISPOSABLE Postgres (TEST_DATABASE_URL, migrated
 * to 0029_site_build_public; skipped without it): atomic quota counters, anonymous drafts by token
 * hash, the audit row, and that no other role can touch the counters.
 */
import { randomUUID } from "node:crypto";
import { createPlatformPool } from "@churchy/db/platform";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SiteDraft } from "@/server/site-builder/draft-schema";
import type * as PlatformDbModule from "./index";

vi.mock("server-only", () => ({}));

const ownerUrl = process.env.TEST_DATABASE_URL;
const unsafe = ["staging", "production"].includes(process.env.APP_ENV ?? "");

describe.skipIf(!ownerUrl || unsafe)("public builder tables on a real database", () => {
  const owner = ownerUrl ? createPlatformPool(ownerUrl) : undefined;
  const hashes: string[] = [];
  let ready = false;
  let mod: typeof PlatformDbModule;
  const day = "2099-01-01";
  const NOW = new Date("2099-01-01T10:00:00Z");

  beforeAll(async () => {
    const role = await owner!.query("select 1 from pg_roles where rolname = 'churchy_platform'");
    const table = await owner!.query("select to_regclass('public.site_build_quota') as t");
    ready = role.rowCount === 1 && table.rows[0]?.t !== null;
    if (!ready) return;
    const url = new URL(ownerUrl!);
    url.searchParams.set("options", "-c role=churchy_platform");
    vi.stubEnv("DATABASE_URL_PLATFORM", url.toString());
    vi.stubEnv("DATABASE_URL", ownerUrl!);
    mod = await import("./index");
  });

  afterAll(async () => {
    await owner?.query("delete from site_build_quota where day = $1", [day]);
    for (const h of hashes)
      await owner?.query("delete from site_drafts where public_token_hash = $1", [h]);
    await owner?.query(
      "delete from audit_log where action = 'site_builder.public_build' and diff ->> 'via' = 'test'",
    );
    await owner?.end();
    vi.unstubAllEnvs();
  });

  const reserve = (ip: string, over: Record<string, unknown> = {}) =>
    new mod.DbQuotaStore().reserve({
      day,
      ipHash: ip,
      ipLimit: 3,
      activeMs: 135_000,
      now: NOW,
      budgetUsd: 20,
      reserveUsd: 0.3,
      ...over,
    });

  it("enforces the per-visitor limit and the running slot", async (ctx) => {
    if (!ready) return ctx.skip();
    const q = new mod.DbQuotaStore();
    const ip = "a".repeat(32);
    const settle = () => q.settle({ day, ipHash: ip, reservedUsd: 0.3, actualUsd: 0.05 });
    expect(await reserve(ip)).toBe("ok");
    expect(await reserve(ip)).toBe("busy");
    await settle();
    expect(await reserve(ip)).toBe("ok");
    await settle();
    expect(await reserve(ip)).toBe("ok");
    await settle();
    expect(await reserve(ip)).toBe("ip_limit");
    // A refused request must not have consumed global budget: 3 builds, 0.15 USD settled.
    const g = await owner!.query(
      "select builds, spent_usd from site_build_quota where scope='global' and day=$1",
      [day],
    );
    expect(g.rows[0].builds).toBe(3);
    expect(Number(g.rows[0].spent_usd)).toBeCloseTo(0.15, 4);
  });

  it("holds the global budget under concurrent requests (atomic across instances)", async (ctx) => {
    if (!ready) return ctx.skip();
    await owner!.query("delete from site_build_quota where day = $1", [day]);
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        reserve(String(i).padStart(2, "0").repeat(16), { budgetUsd: 1, reserveUsd: 0.3 }),
      ),
    );
    expect(results.filter((r) => r === "ok")).toHaveLength(3);
    expect(results.filter((r) => r === "budget")).toHaveLength(9);
    const g = await owner!.query(
      "select builds, spent_usd from site_build_quota where scope='global' and day=$1",
      [day],
    );
    expect(g.rows[0].builds).toBe(3);
    expect(Number(g.rows[0].spent_usd)).toBeCloseTo(0.9, 4);
  });

  it("records a proof-of-work nonce once and purges old days", async (ctx) => {
    if (!ready) return ctx.skip();
    const q = new mod.DbQuotaStore();
    const nonce = randomUUID().replaceAll("-", "").slice(0, 22);
    expect(await q.claimOnce(nonce, day)).toBe(true);
    expect(await q.claimOnce(nonce, day)).toBe(false);
    expect(await q.purgeBefore("2098-12-31")).toBe(0);
    expect(await q.purgeBefore("2099-01-02")).toBeGreaterThan(0);
  });

  const draft = (): SiteDraft => {
    return {
      version: 1,
      meta: {
        sourceUrl: "https://pelda.hu/",
        createdAt: NOW.toISOString(),
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        operatorId: "public",
        consent: { confirmed: true, statement: "attested", at: NOW.toISOString() },
        consentNote: null,
        public: { attestedAt: NOW.toISOString(), host: "pelda.hu", ipHash: "b".repeat(32) },
        model: null,
        usage: { pages: 1, images: 0, bytes: 1, inputTokens: 1, outputTokens: 1, costUsd: 0 },
      },
      church: {
        name: { value: "Próba", confidence: 0.9, sourceUrl: "https://pelda.hu/" },
        shortName: { value: "Próba", confidence: 0.9 },
        tagline: null,
        denomination: { value: "general", confidence: 0.5 },
        welcome: null,
      },
      theme: { primary: null, source: "none" },
      contact: { email: null, phone: null, address: null },
      locations: [],
      serviceTimes: [],
      pages: [],
      posts: [],
      announcements: [],
      images: [],
      warnings: [],
    };
  };

  it("stores an anonymous draft by token hash only, expires it and audits without an address", async (ctx) => {
    if (!ready) return ctx.skip();
    const store = new mod.DbPublicDraftStore();
    const hash = "c".repeat(64);
    hashes.push(hash);
    const { id } = await store.create(draft(), { tokenHash: hash, ipHash: "b".repeat(32) });
    const row = await owner!.query(
      "select created_by, public_token_hash from site_drafts where id = $1",
      [id],
    );
    expect(row.rows[0]).toEqual({ created_by: null, public_token_hash: hash });
    expect((await store.getByTokenHash(hash))?.church.name.value).toBe("Próba");
    expect(await store.getByTokenHash("d".repeat(64))).toBeNull();
    expect(await store.getByTokenHash(hash, new Date(Date.now() + 2 * 3_600_000))).toBeNull();
    // Neither an operator id nor a token hash: refused by the owner check.
    await expect(
      owner!.query(
        "insert into site_drafts (id, source_url, draft, expires_at) values (gen_random_uuid(), 'x', '{}', now())",
      ),
    ).rejects.toThrow();
    await mod.writePublicBuildAudit({
      entityId: id,
      ipHash: "b".repeat(32),
      diff: { host: "pelda.hu", via: "test" },
    });
    const audit = await owner!.query(
      "select actor_user_id, ip_hash, diff from audit_log where entity_id = $1",
      [id],
    );
    expect(audit.rows[0].actor_user_id).toBeNull();
    expect(audit.rows[0].ip_hash).toBe("b".repeat(32));
  });

  it("is invisible to the tenant and music roles", async (ctx) => {
    if (!ready) return ctx.skip();
    for (const role of ["churchy_app", "churchy_music"]) {
      const client = await owner!.connect();
      try {
        await client.query("begin");
        await client.query(`set local role ${role}`);
        await expect(client.query("select 1 from site_build_quota")).rejects.toThrow(
          /permission denied/,
        );
      } finally {
        await client.query("rollback");
        client.release();
      }
    }
  });
});
