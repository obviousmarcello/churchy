import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Membership } from "@churchy/contracts";
// eslint-disable-next-line no-restricted-imports -- seed-data check (plan catalog), not application code
import { defaultDemoDataset } from "@churchy/data-mock";
import type { Actor } from "@churchy/policy";
import { entitlements, type Entitlements } from "@/lib/plans/entitlements";
import { demoDirectory } from "@/server/data-adapters";
import { canOpenAdminSection, getAdminSections } from "@/server/admin";
import { getModuleState, moduleOnFor } from "./modules";
import { getEnabledPublicModules } from "./public-seo";
import {
  publicSiteGuard,
  publicSiteOn,
  requirePublicSite,
  requireWebsiteEditing,
} from "./public-site-gate";
import { getRequestRepositories } from "./repositories";
import { actorFromIdentity, resetActorResolver, setActorResolver } from "./session";
import { getWorkspaceSections } from "./workspace-nav";

/*
 * Munkatér-only plan (owner decision 2026-12-06): `entitlements().publicSite` is false, so the
 * website editing is hidden and a 404, the public host redirects (302) to the church's own site,
 * and the workspace keeps working. The plan is the test's; the church and its data are the
 * mock repositories'.
 */

vi.mock("server-only", () => ({}));
vi.mock("@/i18n/server", () => ({ getT: async () => (key: string) => key }));

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
  }),
  headers: async () => new Headers(),
}));

let current: Entitlements;
vi.mock("@/server/entitlements", () => ({
  getRequestEntitlements: async () => current,
  entitlementsFor: async () => current,
}));

const TENANT = demoDirectory().defaultTenantId;
const plans = defaultDemoDataset().plans;
const planOf = (key: string) => plans.find((p) => p.key === key)!;
const workspacePlan = planOf("ws_l300");

const full = (): Entitlements =>
  entitlements({ websitePlan: planOf("teljes"), workspacePlan, deal: null });
const munkaterOnly = (): Entitlements =>
  entitlements({ websitePlan: planOf("munkater"), workspacePlan, deal: null });

function owner(): Actor {
  const membership: Membership = {
    tenantId: TENANT,
    userId: "user-owner",
    role: "owner",
    groupIds: [],
    wsRoles: ["leader"],
    teamIds: [],
    roomIds: [],
    hrCategoryIds: [],
    active: true,
    invitedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  return actorFromIdentity({
    kind: "tenant",
    tenantId: TENANT,
    userId: "user-owner",
    personId: "person-owner",
    membership,
    teamMembers: [],
    directReportPersonIds: [],
    hrCategories: [],
  });
}

async function readTenant() {
  const repos = await getRequestRepositories();
  const ctx = { tenantId: TENANT, actor: { userId: "user-owner", personId: "person-owner" } };
  return { repos, ctx, tenant: (await repos.tenants.current(ctx))! };
}

let originalConfig: Awaited<ReturnType<typeof readTenant>>["tenant"]["siteConfig"];

beforeEach(async () => {
  setActorResolver(owner);
  current = full();
  originalConfig = (await readTenant()).tenant.siteConfig;
});
afterEach(async () => {
  resetActorResolver();
  jar.clear();
  const { repos, ctx } = await readTenant();
  await repos.tenants.updateSiteConfig(ctx, originalConfig);
});

/** The `notFound()` error of `next/navigation`. */
const NOT_FOUND = { digest: expect.stringContaining("404") };

/** Website editing: gone from the nav and a 404 on its routes. */
const WEBSITE_SECTIONS = [
  "news",
  "announcements",
  "pages",
  "staff",
  "locations",
  "schedule",
  "requests",
  "appearance",
  "domain",
];
/** What a church keeps without the website: users, plan, billing, Modulok, address and sign-in link. */
const KEPT_SECTIONS = ["users", "modules", "plan", "billing", "externalSite", "adminRooms"];

describe("Munkatér-only plan (no public site)", () => {
  it("the plan has no public site and no website module, but allows the workspace", () => {
    const e = munkaterOnly();
    expect(e).toMatchObject({ publicSite: false, modules: [], workspaceAllowed: true });
    expect(e.wsModules.length).toBeGreaterThan(0);
    expect(full().publicSite).toBe(true);
  });

  it("hides the website sections and keeps the settings and the workspace", async () => {
    current = munkaterOnly();
    const ids = (await getAdminSections()).map((s) => s.id);
    for (const id of WEBSITE_SECTIONS) expect(ids, id).not.toContain(id);
    for (const id of KEPT_SECTIONS) expect(ids, id).toContain(id);
    expect(await moduleOnFor("ws.calendar")).toBe(true);
    expect((await getModuleState()).has("news")).toBe(false);
    expect((await getWorkspaceSections()).length).toBeGreaterThan(0);
  });

  it("answers 404 on the website sections and opens the kept ones", async () => {
    current = munkaterOnly();
    for (const id of WEBSITE_SECTIONS) {
      await expect(canOpenAdminSection(id), id).rejects.toMatchObject(NOT_FOUND);
    }
    for (const id of KEPT_SECTIONS) expect(await canOpenAdminSection(id), id).toBe(true);
    await expect(requireWebsiteEditing()).rejects.toMatchObject(NOT_FOUND);
  });

  it("puts nothing on the public site", async () => {
    current = munkaterOnly();
    expect((await getEnabledPublicModules()).size).toBe(0);
    await expect(requirePublicSite()).rejects.toMatchObject(NOT_FOUND);
    expect(await publicSiteOn()).toBe(false);
  });

  it("a plan with a website keeps everything", async () => {
    const ids = (await getAdminSections()).map((s) => s.id);
    for (const id of [...WEBSITE_SECTIONS, ...KEPT_SECTIONS]) expect(ids, id).toContain(id);
    await expect(requireWebsiteEditing()).resolves.toBeUndefined();
    await expect(requirePublicSite()).resolves.toBeUndefined();
    expect(await publicSiteGuard()).toBeNull();
  });

  it("the public host is a bare 404 without an address and a 302 with one, never a cookie", async () => {
    current = munkaterOnly();
    const missing = await publicSiteGuard();
    expect(missing?.status).toBe(404);
    expect(missing?.headers.get("set-cookie")).toBeNull();

    const { repos, ctx, tenant } = await readTenant();
    await repos.tenants.updateSiteConfig(ctx, {
      ...tenant.siteConfig,
      externalSiteUrl: "https://example.org",
    });
    const redirect = await publicSiteGuard();
    expect(redirect?.status).toBe(302);
    expect(redirect?.headers.get("location")).toBe("https://example.org");
    expect(redirect?.headers.get("set-cookie")).toBeNull();
  });
});
