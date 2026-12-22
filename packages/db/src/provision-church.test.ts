import { describe, expect, it } from "vitest";
import { provisionChurch, type ProvisionQueryable } from "./provision-church";

const input = {
  slug: "golgota",
  name: "Golgota Budapest",
  denomination: "ev",
  ownerEmail: "Owner@Example.test",
  ownerName: "dr. Teszt Elek",
  externalSiteUrl: "https://golgotabudapest.hu",
};

function fake(opts: { plans?: number; taken?: boolean; org?: boolean; user?: boolean } = {}) {
  const calls: { sql: string; values: readonly unknown[] }[] = [];
  const db: ProvisionQueryable = {
    async query<R>(sql: string, values: readonly unknown[] = []) {
      calls.push({ sql, values });
      let rows: unknown[] = [];
      if (sql.includes("from plans")) rows = Array(opts.plans ?? 2).fill({ key: "x" });
      else if (sql.includes("from tenants")) rows = opts.taken ? [{}] : [];
      else if (sql.includes("from organizations")) rows = opts.org ? [{}] : [];
      else if (sql.includes("auth.users")) rows = opts.user === false ? [] : [{ id: "u-1" }];
      return { rows: rows as R[] };
    },
  };
  return { db, calls };
}
const writes = (c: { sql: string }[]) => c.filter((x) => /^\s*insert/i.test(x.sql));

describe("provisionChurch", () => {
  it("creates the tenant on the munkater plan with owner, person and audit entry", async () => {
    const { db, calls } = fake();
    const res = await provisionChurch(db, input);
    expect(res).toMatchObject({ ok: true, slug: "golgota" });
    const tenant = calls.find((c) => c.sql.includes("insert into tenants"))!;
    expect(tenant.sql).toContain("'munkater'::plan_key");
    expect(tenant.values[4]).toBe("s50");
    expect(JSON.parse(tenant.values[5] as string)).toEqual({
      externalSiteUrl: "https://golgotabudapest.hu",
    });
    expect(writes(calls).map((c) => /insert into (\w+)/.exec(c.sql)![1])).toEqual([
      "tenants",
      "profiles",
      "memberships",
      "people",
      "audit_log",
    ]);
    const person = calls.find((c) => c.sql.includes("insert into people"))!;
    expect(person.values.slice(3, 6)).toEqual(["dr.", "Teszt", "Elek"]);
    // The e-mail is lower-cased for the lookup, and never written to the audit log.
    expect(calls.find((c) => c.sql.includes("auth.users"))!.values).toEqual(["owner@example.test"]);
    const audit = calls.find((c) => c.sql.includes("insert into audit_log"))!;
    expect(JSON.stringify(audit.values)).not.toMatch(/example\.test|Teszt/);
  });

  it.each([
    ["slug_taken", { taken: true }],
    ["organization_slug", { org: true }],
    ["owner_not_found", { user: false }],
    ["plan_missing", { plans: 1 }],
  ] as const)("%s: refuses and writes nothing", async (reason, opts) => {
    const { db, calls } = fake(opts);
    expect(await provisionChurch(db, input)).toMatchObject({ ok: false, reason });
    expect(writes(calls)).toEqual([]);
  });

  it.each([
    [{ slug: "Golgota Budapest" }, "slug"],
    [{ denomination: "szekta" }, "denomination"],
    [{ ownerEmail: "nope" }, "ownerEmail"],
    [{ wsTier: "none" }, "wsTier"],
    [{ externalSiteUrl: "http://golgotabudapest.hu" }, "externalSiteUrl"],
  ])("invalid input %j is rejected before any query", async (patch, field) => {
    const { db, calls } = fake();
    const res = await provisionChurch(db, { ...input, ...patch });
    expect(res).toMatchObject({ ok: false, reason: "invalid" });
    expect((res as { detail: string }).detail).toContain(field);
    expect(calls).toEqual([]);
  });
});
