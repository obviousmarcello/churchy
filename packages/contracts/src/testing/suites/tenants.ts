import { expect, it } from "vitest";
import { ModuleKeySchema } from "../../modules/tenants";
import { defineContractSuite, expectContractError, ids, uniq } from "../harness";

const hostname = () => `${uniq("plebania")}.example.test`;

export const tenantsContract = defineContractSuite("tenants", (t) => {
  it("returns the ctx tenant (also to anonymous visitors) and nothing for other scopes", async () => {
    expect((await t.repo.current(t.ctx.a))?.id).toBe(t.env.tenantA);
    expect((await t.repo.current(t.ctx.anonA))?.id).toBe(t.env.tenantA);
    expect((await t.repo.current(t.ctx.b))?.id).toBe(t.env.tenantB);
    expect(await t.repo.current(t.ctx.org)).toBeNull();
    expect(await t.repo.current(t.ctx.platform)).toBeNull();
  });

  it("creates tenants from a platform context only", async () => {
    const slug = uniq("teszt");
    const created = await t.repo.create(t.ctx.platform, {
      slug,
      name: "Teszt Református Egyházközség",
      denomination: "ref",
    });
    expect(created).toMatchObject({ slug, status: "active", planKey: "ingyenes", wsTier: "none" });
    expect((await t.repo.findBySlug(t.ctx.platform, slug))?.tenantId).toBe(created.id);
    await expectContractError(
      t.repo.create(t.ctx.platform, { slug, name: "Másik", denomination: "rk" }),
      "CONFLICT",
    );
    await expectContractError(
      t.repo.create(t.ctx.platform, { slug: "Rossz Slug", name: "X", denomination: "rk" }),
      "VALIDATION",
    );
    await expectContractError(t.repo.findBySlug(t.ctx.a, slug), "CONTEXT");
  });

  it("lists every church as a summary for a platform operator only", async () => {
    const all = await t.repo.listAll(t.ctx.platform);
    const ids = all.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining([t.env.tenantA, t.env.tenantB]));
    expect(Object.keys(all[0]!).sort()).toEqual(
      ["denomination", "id", "launchedAt", "name", "planKey", "slug", "status", "wsTier"].sort(),
    );
    const names = all.map((x) => x.name);
    const collator = new Intl.Collator("hu", { sensitivity: "base" });
    expect([...names].sort(collator.compare)).toEqual(names);
    await expectContractError(t.repo.listAll(t.ctx.a), "CONTEXT");
    await expectContractError(t.repo.listAll(t.ctx.org), "CONTEXT");
    await expectContractError(t.repo.listAll({ actor: t.ctx.anonA.actor }), "FORBIDDEN");
  });

  it("stores site-config overrides and validates them", async () => {
    const updated = await t.repo.updateSiteConfig(t.ctx.a, {
      identity: { shortName: "Belvárosi Plébánia" },
      theme: { themeId: "ujsag" },
    });
    expect(updated.siteConfig.identity?.shortName).toBe("Belvárosi Plébánia");
    await expectContractError(
      t.repo.updateSiteConfig(t.ctx.a, {
        theme: { colors: { primary: "piros", secondary: "#ffffff" } },
      }),
      "VALIDATION",
    );
    expect((await t.repo.current(t.ctx.b))?.siteConfig.identity?.shortName).not.toBe(
      "Belvárosi Plébánia",
    );
  });

  it("persists module switches (website and workspace) and reads them back", async () => {
    const saved = await t.repo.updateSiteConfig(t.ctx.a, {
      modules: { news: false, giving: true },
      workspaceModules: { "ws.calendar": true, "ws.hr": false },
    });
    expect(saved.siteConfig.modules).toEqual({ news: false, giving: true });
    expect(saved.siteConfig.workspaceModules).toEqual({ "ws.calendar": true, "ws.hr": false });
    const again = await t.repo.current(t.ctx.a);
    expect(again?.siteConfig.modules).toEqual({ news: false, giving: true });
    expect(again?.siteConfig.workspaceModules).toEqual({ "ws.calendar": true, "ws.hr": false });
    // The anonymous public site sees the same stored switches; another church sees none of them.
    expect((await t.repo.current(t.ctx.anonA))?.siteConfig.modules).toEqual({
      news: false,
      giving: true,
    });
    expect((await t.repo.current(t.ctx.b))?.siteConfig.modules?.giving).not.toBe(true);
    expect((await t.repo.current(t.ctx.b))?.siteConfig.workspaceModules).not.toEqual(
      again?.siteConfig.workspaceModules,
    );
    // The stored overrides are replaced as a whole.
    const cleared = await t.repo.updateSiteConfig(t.ctx.a, {});
    expect(cleared.siteConfig.modules).toBeUndefined();
    expect((await t.repo.current(t.ctx.a))?.siteConfig.workspaceModules).toBeUndefined();
  });

  it("stores the church's own website address (https only) and reads it back", async () => {
    const saved = await t.repo.updateSiteConfig(t.ctx.a, {
      externalSiteUrl: "https://example.org",
    });
    expect(saved.siteConfig.externalSiteUrl).toBe("https://example.org");
    expect((await t.repo.current(t.ctx.a))?.siteConfig.externalSiteUrl).toBe("https://example.org");
    // The anonymous public host reads it to redirect; another church has none.
    expect((await t.repo.current(t.ctx.anonA))?.siteConfig.externalSiteUrl).toBe(
      "https://example.org",
    );
    expect((await t.repo.current(t.ctx.b))?.siteConfig.externalSiteUrl).toBeUndefined();
    for (const bad of [
      "http://example.org",
      "javascript:alert(1)",
      "https://user:secret@example.org",
      "example.org",
    ]) {
      await expectContractError(
        t.repo.updateSiteConfig(t.ctx.a, { externalSiteUrl: bad }),
        "VALIDATION",
      );
    }
    expect((await t.repo.current(t.ctx.a))?.siteConfig.externalSiteUrl).toBe("https://example.org");
    await t.repo.updateSiteConfig(t.ctx.a, {});
  });

  it("keeps the stored switch of a module that is not in the plan", async () => {
    const billing = t.need("billing");
    const before = await billing.getEntitlementSources(t.ctx.a);
    const outside =
      ModuleKeySchema.options.find(
        (key) => !before.websitePlan.entitlements.modules.includes(key),
      ) ?? "livestream";
    await t.repo.updateSiteConfig(t.ctx.a, { modules: { [outside]: true } });
    // The switch is stored and read back as set; the plan, not the stored switch, decides what is
    // entitled — saving settings never changes the entitlement sources.
    expect((await t.repo.current(t.ctx.a))?.siteConfig.modules?.[outside]).toBe(true);
    expect(await billing.getEntitlementSources(t.ctx.a)).toEqual(before);
    await t.repo.updateSiteConfig(t.ctx.a, {});
  });

  it("updates tenant-level fields and nothing of another church", async () => {
    const before = await t.repo.current(t.ctx.b);
    const renamed = await t.repo.update(t.ctx.a, { name: "Átnevezett Plébánia" });
    expect(renamed).toMatchObject({ id: t.env.tenantA, name: "Átnevezett Plébánia" });
    expect((await t.repo.current(t.ctx.a))?.name).toBe("Átnevezett Plébánia");
    expect(await t.repo.current(t.ctx.b)).toEqual(before);
    const launched = await t.repo.update(t.ctx.a, { launchedAt: "2026-12-06T10:00:00+01:00" });
    expect(Date.parse(launched.launchedAt ?? "")).toBe(Date.parse("2026-12-06T10:00:00+01:00"));
    await t.repo.update(t.ctx.a, { name: "Minta Plébánia" });
  });

  it("denies writes to anonymous visitors and to organization and platform contexts", async () => {
    await expectContractError(t.repo.updateSiteConfig(t.ctx.anonA, {}), "FORBIDDEN");
    await expectContractError(t.repo.update(t.ctx.anonA, { name: "Nem" }), "FORBIDDEN");
    await expectContractError(t.repo.updateSiteConfig(t.ctx.org, {}), "CONTEXT");
    await expectContractError(t.repo.update(t.ctx.platform, { name: "Nem" }), "CONTEXT");
    expect((await t.repo.current(t.ctx.a))?.name).not.toBe("Nem");
  });

  it("stores the giving details of the support page, incl. the BIC for the QR code", async () => {
    const giving = {
      accountName: "Minta Egyházközség",
      accountNumber: "11773016-11111018-00000000",
      bic: "OTPVHUHB",
      reference: "Adomány",
      szja1TechnicalNumber: "0000",
      foundationTaxNumber: "10000000-1-01",
      showQr: true,
    };
    const updated = await t.repo.updateSiteConfig(t.ctx.a, { giving });
    expect(updated.siteConfig.giving).toEqual(giving);
    expect((await t.repo.current(t.ctx.a))?.siteConfig.giving).toEqual(giving);
    await expectContractError(
      t.repo.updateSiteConfig(t.ctx.a, { giving: { bic: "otp" } }),
      "VALIDATION",
    );
  });

  it("manages domains; only verified ones resolve", async () => {
    const host = hostname();
    const domain = await t.repo.addDomain(t.ctx.a, { hostname: host });
    expect(domain).toMatchObject({
      tenantId: t.env.tenantA,
      verifiedAt: null,
      tlsStatus: "pending",
    });
    expect(await t.repo.findByHostname(t.ctx.platform, host)).toBeNull();
    await t.repo.updateDomain(t.ctx.a, domain.id, {
      verifiedAt: "2026-11-13T10:00:00+01:00",
      tlsStatus: "issued",
    });
    await t.repo.setPrimaryDomain(t.ctx.a, domain.id);
    const resolved = await t.repo.findByHostname(t.ctx.platform, host);
    expect(resolved?.tenantId).toBe(t.env.tenantA);
    expect(resolved?.primaryHostname).toBe(host);
    await expectContractError(t.repo.addDomain(t.ctx.a, { hostname: "nem host" }), "VALIDATION");
  });

  it("keeps domains and redirects tenant-scoped", async () => {
    const host = hostname();
    const domain = await t.repo.addDomain(t.ctx.a, { hostname: host });
    expect(ids(await t.repo.listDomains(t.ctx.b))).not.toContain(domain.id);
    await expectContractError(t.repo.addDomain(t.ctx.b, { hostname: host }), "CONFLICT");
    await expectContractError(t.repo.removeDomain(t.ctx.b, domain.id), "NOT_FOUND");
    await expectContractError(t.repo.setPrimaryDomain(t.ctx.b, domain.id), "NOT_FOUND");
    expect(ids(await t.repo.listDomains(t.ctx.a))).toContain(domain.id);

    const from = `/${uniq("miserend")}`;
    await t.repo.upsertRedirect(t.ctx.a, { fromPath: from, toPath: "/istentiszteleti-rend" });
    expect((await t.repo.findRedirect(t.ctx.anonA, from))?.toPath).toBe("/istentiszteleti-rend");
    expect(await t.repo.findRedirect(t.ctx.anonB, from)).toBeNull();

    await t.repo.removeDomain(t.ctx.a, domain.id);
    expect(ids(await t.repo.listDomains(t.ctx.a))).not.toContain(domain.id);
  });
});
