import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Membership, WorkspaceModuleKey, ModuleKey } from "@churchy/contracts";
// eslint-disable-next-line no-restricted-imports -- seed-data check (plan catalog), not application code
import { defaultDemoDataset } from "@churchy/data-mock";
import type { Actor } from "@churchy/policy";
import { entitlements, type Entitlements } from "@/lib/plans/entitlements";
import { workspaceModuleRows } from "@/lib/plans/modules";
import { demoDirectory } from "@/server/data-adapters";
import { getAdminSections, canOpenAdminSection } from "@/server/admin";
import { createRoom } from "@/server/room-admin-actions";
import {
  createAnnouncement,
  createEvent,
  createLocation,
  createNews,
} from "@/server/content-actions";
import { saveTeamMember } from "@/server/workspace-team-actions";
import { respondToAssignment } from "@/server/workspace-actions";
import { createWorkspaceEvent } from "@/server/workspace-event-actions";
import { requestSubstitute } from "@/server/hr-substitute-actions";
import { submitTicket, takeTicket } from "@/server/hr-actions";
import { checkBooking, decideBooking } from "@/server/room-actions";
import { addPlanComment, assignPerson, savePlanItems } from "@/server/worship-actions";
import { savePeriod } from "@/app/munkater/weboldal/rend/actions";
import { saveFormDefinition } from "@/server/request-actions";
import {
  getModuleState,
  moduleNavGate,
  moduleOnFor,
  requireModule,
  withModule,
  type AnyModuleKey,
} from "./modules";
import { getEnabledPublicModules, getPublicSite } from "./public-seo";
import { requirePublicModule } from "./plans";
import { resetPolicyAuditSink, setPolicyAuditSink, type PolicyAuditEvent } from "./policy";
import { getRequestRepositories } from "./repositories";
import { actorFromIdentity, resetActorResolver, setActorResolver } from "./session";
import { getWorkspaceSections } from "./workspace-nav";

/*
 * Module switches block, they do not only hide (D-25 AC1, D-87): one source of truth for what a
 * plan includes (`entitlements()`), and every route, nav item, Modulok row and server action asks
 * the same state (`server/modules.ts`). The plan is the test's; the church, its switches and the
 * demo data are the mock repositories'.
 */

// The module state reads the plans through `server/platform-db` (server-only, not loadable here).
vi.mock("server-only", () => ({}));

// The nav labels are not under test: the translator answers with the key.
vi.mock("@/i18n/server", () => ({ getT: async () => (key: string) => key }));

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
  }),
  headers: async () => new Headers(),
}));

// The plan of the church under test (the church itself is the demo's).
let current: Entitlements;
vi.mock("@/server/entitlements", () => ({
  getRequestEntitlements: async () => current,
  entitlementsFor: async () => current,
}));

const TENANT = demoDirectory().defaultTenantId;
const plans = defaultDemoDataset().plans;
const websitePlan = plans.find((p) => p.key === "teljes")!;
const workspacePlan = plans.find((p) => p.key === "ws_l300")!;

/** The entitlements of the full plans, minus the named modules. */
function planWithout(...keys: AnyModuleKey[]): Entitlements {
  return entitlements({
    websitePlan: {
      ...websitePlan,
      entitlements: {
        ...websitePlan.entitlements,
        modules: websitePlan.entitlements.modules.filter((m) => !keys.includes(m)),
      },
    },
    workspacePlan: {
      ...workspacePlan,
      entitlements: {
        ...workspacePlan.entitlements,
        wsModules: workspacePlan.entitlements.wsModules.filter((m) => !keys.includes(m)),
      },
    },
    deal: null,
  });
}

/** Everything a church can have: the owner, who is also the workspace leader. */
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
    userId: membership.userId,
    personId: "person-owner",
    membership,
    teamMembers: [],
    directReportPersonIds: [],
    hrCategories: [],
  });
}

let audit: PolicyAuditEvent[] = [];
let originalConfig: Awaited<ReturnType<typeof readTenant>>["tenant"]["siteConfig"];
async function readTenant() {
  const repos = await getRequestRepositories();
  const ctx = { tenantId: TENANT, actor: { userId: "user-owner", personId: "person-owner" } };
  return { repos, ctx, tenant: (await repos.tenants.current(ctx))! };
}

beforeEach(async () => {
  audit = [];
  setPolicyAuditSink((e) => audit.push(e));
  setActorResolver(owner);
  current = planWithout();
  originalConfig = (await readTenant()).tenant.siteConfig;
});
afterEach(async () => {
  resetActorResolver();
  resetPolicyAuditSink();
  jar.clear();
  const { repos, ctx } = await readTenant();
  await repos.tenants.updateSiteConfig(ctx, originalConfig);
});

/** The `notFound()` error of `next/navigation`. */
const NOT_FOUND = { digest: expect.stringContaining("404") };

/** Switches workspace modules off in the church's own settings (not in the plan). */
async function switchOff(...keys: WorkspaceModuleKey[]): Promise<void> {
  const { repos, ctx, tenant } = await readTenant();
  const workspaceModules = { ...tenant.siteConfig.workspaceModules };
  for (const key of keys) workspaceModules[key] = false;
  await repos.tenants.updateSiteConfig(ctx, { ...tenant.siteConfig, workspaceModules });
}

/** Switches website modules off in the church's own settings. */
async function switchOffWebsite(...keys: ModuleKey[]): Promise<void> {
  const { repos, ctx, tenant } = await readTenant();
  const modules = { ...tenant.siteConfig.modules };
  for (const key of keys) modules[key] = false;
  await repos.tenants.updateSiteConfig(ctx, { ...tenant.siteConfig, modules });
}

/** Munkatér nav item of each workspace module that has one. */
const WS_NAV: readonly (readonly [WorkspaceModuleKey, string])[] = [
  ["ws.calendar", "calendar"],
  ["ws.directory", "directory"],
  ["ws.teams", "teams"],
  ["ws.rooms", "rooms"],
  ["ws.worship", "worship"],
  ["ws.hr", "hr"],
  ["ws.hr.leave", "absences"],
];

/** Weboldal nav item of each website module that has one. */
const SITE_NAV: readonly (readonly [ModuleKey, string])[] = [
  ["news", "news"],
  ["announcements", "announcements"],
  ["staff", "staff"],
  ["locations", "locations"],
  ["schedule", "schedule"],
  ["rites", "requests"],
];

describe("a module the plan does not include is off everywhere (D-87, D-25)", () => {
  it("the plan data alone decides: with everything included, every module is on", async () => {
    const state = await getModuleState();
    for (const [key] of WS_NAV) expect(state.has(key), key).toBe(true);
    for (const [key] of SITE_NAV) expect(state.has(key), key).toBe(true);
    const sections = (await getWorkspaceSections()).map((s) => s.id);
    for (const [, id] of WS_NAV) expect(sections, id).toContain(id);
    const admin = (await getAdminSections()).map((s) => s.id);
    for (const [, id] of SITE_NAV) expect(admin, id).toContain(id);
  });

  for (const [key, navId] of WS_NAV) {
    it(`${key}: off in the nav, the route and the Modulok row`, async () => {
      current = planWithout(key);
      expect(await moduleOnFor(key)).toBe(false);
      // Nav: the section is not listed, even for the owner who may use everything else.
      expect((await getWorkspaceSections()).map((s) => s.id)).not.toContain(navId);
      expect((await moduleNavGate())(key)).toBe(false);
      // Route: a 404, not a hidden link.
      await expect(requireModule(key)).rejects.toMatchObject(NOT_FOUND);
      // Modulok row: shown locked (outside the plan), never on.
      const row = workspaceModuleRows(current, {}).find((r) => r.key === key);
      expect(row).toMatchObject({ entitled: false, enabled: false });
    });
  }

  for (const [key, navId] of SITE_NAV) {
    it(`${key}: off in the nav, the admin pages and the public site`, async () => {
      current = planWithout(key);
      expect((await getAdminSections()).map((s) => s.id)).not.toContain(navId);
      await expect(canOpenAdminSection(navId)).rejects.toMatchObject(NOT_FOUND);
      expect((await getEnabledPublicModules()).has(key)).toBe(false);
      await expect(requirePublicModule(key)).rejects.toMatchObject(NOT_FOUND);
      // The public site's own config agrees (home sections, header, footer, sitemap read it).
      expect((await getPublicSite())?.config.modules[key]).toBe(false);
    });
  }

  it("music modules keep their rules: off by default, and the parent must be on", async () => {
    // Off until the church switches it on, whatever the plan says.
    const { repos, ctx, tenant } = await readTenant();
    const workspaceModules = { ...tenant.siteConfig.workspaceModules };
    delete workspaceModules["ws.music.songs.pdfs"];
    await repos.tenants.updateSiteConfig(ctx, { ...tenant.siteConfig, workspaceModules });
    expect(await moduleOnFor("ws.music.songs.pdfs")).toBe(false);
    await repos.tenants.updateSiteConfig(ctx, {
      ...tenant.siteConfig,
      workspaceModules: { ...workspaceModules, "ws.music.songs.pdfs": true },
    });
    expect(await moduleOnFor("ws.music.songs.pdfs")).toBe(true);
    // The parent leaves the plan: the child goes with it.
    current = planWithout("ws.music.songs");
    expect(await moduleOnFor("ws.music.songs.pdfs")).toBe(false);
  });
});

describe("a module the church switched off is off everywhere (D-25 AC1)", () => {
  for (const [key, navId] of WS_NAV) {
    it(`${key}: hidden, 404, not blocked by the plan`, async () => {
      await switchOff(key);
      expect(await moduleOnFor(key)).toBe(false);
      expect((await getWorkspaceSections()).map((s) => s.id)).not.toContain(navId);
      await expect(requireModule(key)).rejects.toMatchObject(NOT_FOUND);
      // The plan still includes it: the row is entitled but off (the editor can switch it back on).
      const { tenant } = await readTenant();
      expect(
        workspaceModuleRows(current, tenant.siteConfig.workspaceModules).find((r) => r.key === key),
      ).toMatchObject({ entitled: true, enabled: false });
    });
  }

  for (const [key, navId] of SITE_NAV) {
    it(`${key}: hidden in the admin, 404 on the public site; Modulok stays reachable`, async () => {
      await switchOffWebsite(key);
      const admin = (await getAdminSections()).map((s) => s.id);
      expect(admin).not.toContain(navId);
      // The editor must still reach Modulok to switch it back on.
      expect(admin).toContain("modules");
      await expect(canOpenAdminSection(navId)).rejects.toMatchObject(NOT_FOUND);
      await expect(requirePublicModule(key)).rejects.toMatchObject(NOT_FOUND);
    });
  }

  it("the events section is gone only when both of its surfaces are off", async () => {
    await switchOffWebsite("events");
    // The workspace's internal events (music) are still on: the section stays.
    expect((await getModuleState()).has("ws.music.events")).toBe(true);
    expect((await getModuleState()).has("events")).toBe(false);
  });
});

describe("withModule() in a resource resolver", () => {
  it("answers null (404) with the module off, and runs the resolver with it on", async () => {
    const resolve = vi.fn(async () => ({ tenantId: TENANT }));
    const gated = withModule("ws.hr", resolve);
    const scope = {} as never;
    expect(await gated(scope)).toEqual({ tenantId: TENANT });
    current = planWithout("ws.hr");
    resolve.mockClear();
    expect(await gated(scope)).toBeNull();
    // Nothing is loaded for a module that is off.
    expect(resolve).not.toHaveBeenCalled();
  });

  it("needs every named module", async () => {
    const gated = withModule(["ws.hr", "ws.hr.leave"], async () => ({ tenantId: TENANT }));
    expect(await gated({} as never)).not.toBeNull();
    current = planWithout("ws.hr.leave");
    expect(await gated({} as never)).toBeNull();
  });
});

/**
 * Server actions: with the module off a permitted actor gets a 404 from the resolver (audit code
 * `not_found`); with it on the resolver passes (the action then runs, or `can()` answers).
 */
describe("server actions are blocked, not only hidden", () => {
  const idle = { status: "idle" } as const;
  const form = () => new FormData();

  interface Case {
    readonly name: string;
    readonly module: AnyModuleKey;
    readonly run: () => Promise<unknown>;
  }

  /** What a permitted actor gets, and whether the resolver (the module gate) refused. */
  async function attempt(run: () => Promise<unknown>) {
    audit = [];
    let result: unknown;
    try {
      result = await run();
    } catch (error) {
      result = { threw: String((error as { digest?: string }).digest ?? error) };
    }
    return {
      result,
      resolverNull: audit.some((e) => e.type === "policy.denied" && e.code === "not_found"),
    };
  }

  const cases: Case[] = [
    // Website content.
    { name: "createNews", module: "news", run: () => createNews(idle, form()) },
    {
      name: "createAnnouncement",
      module: "announcements",
      run: () => createAnnouncement(idle, form()),
    },
    { name: "createEvent", module: "events", run: () => createEvent(idle, form()) },
    { name: "createLocation", module: "locations", run: () => createLocation(idle, form()) },
    { name: "savePeriod", module: "schedule", run: () => savePeriod({} as never) },
    {
      name: "saveFormDefinition",
      module: "rites",
      run: () => saveFormDefinition(null, idle as never, form()),
    },
    // Room setup is a workspace (rooms) matter.
    { name: "createRoom", module: "ws.rooms", run: () => createRoom(idle, form()) },
  ];

  for (const c of cases) {
    it(`${c.name} (${c.module}): 404 when off, passes the gate when on`, async () => {
      const on = await attempt(c.run);
      expect(on.resolverNull, `${c.name} on`).toBe(false);
      current = planWithout(c.module);
      const off = await attempt(c.run);
      expect(off.result).toEqual({ ok: false, status: 404 });
      expect(off.resolverNull).toBe(true);
    });

    it(`${c.name} (${c.module}): 404 when the church switched it off`, async () => {
      if (c.module.startsWith("ws.")) await switchOff(c.module as WorkspaceModuleKey);
      else await switchOffWebsite(c.module as ModuleKey);
      const off = await attempt(c.run);
      expect(off.result).toEqual({ ok: false, status: 404 });
    });
  }

  // Actions that name a record: the demo's own rows make the resolver pass when the module is on.
  it("workspace modules: team, calendar, HR, rooms, worship and leave actions", async () => {
    const { repos, ctx } = await readTenant();
    const [team] = await repos.teams.list(ctx);
    const [room] = await repos.rooms.list(ctx);
    const [booking] = await repos.bookings.list(ctx, {
      from: "2000-01-01T00:00:00Z",
      to: "2100-01-01T00:00:00Z",
    });
    const [category] = await repos.hr.listCategories(ctx);
    const [ticket] = await repos.hr.listTickets(ctx, {});
    const [plan] = await repos.servicePlans.list(ctx, {});
    const [assignment] = await repos.assignments.list(ctx, {});
    for (const [name, row] of Object.entries({
      team,
      room,
      booking,
      category,
      ticket,
      plan,
      assignment,
    })) {
      expect(row, `demo ${name}`).toBeDefined();
    }

    const eventForm = new FormData();
    eventForm.set("visibility", "private");
    eventForm.set("title", "Próba");
    const rows: [AnyModuleKey, string, () => Promise<unknown>][] = [
      ["ws.teams", "saveTeamMember", () => saveTeamMember(team!.id, idle, form())],
      ["ws.calendar", "createWorkspaceEvent", () => createWorkspaceEvent(idle, eventForm)],
      ["ws.hr", "submitTicket", () => submitTicket(category!.id, idle, form())],
      ["ws.hr", "takeTicket", () => takeTicket(ticket!.id)],
      ["ws.rooms", "checkBooking", () => checkBooking({ roomId: room!.id } as never)],
      ["ws.rooms", "decideBooking", () => decideBooking(booking!.id, "approved")],
      ["ws.worship", "savePlanItems", () => savePlanItems(plan!.id, [])],
      ["ws.worship", "addPlanComment", () => addPlanComment(plan!.id, "Köszönöm", null, [])],
      ["ws.worship", "assignPerson", () => assignPerson(team!.id, plan!.id, "x", "y")],
      ["ws.worship", "respondToAssignment", () => respondToAssignment(assignment!.id, true)],
      ["ws.hr.leave", "requestSubstitute", () => requestSubstitute(assignment!.id, "person-x")],
    ];
    for (const [module, name, run] of rows) {
      current = planWithout();
      const on = await attempt(run);
      expect(on.resolverNull, `${name}: the gate passes with ${module} on`).toBe(false);
      current = planWithout(module);
      const off = await attempt(run);
      expect(off.result, name).toEqual({ ok: false, status: 404 });
      expect(off.resolverNull, name).toBe(true);
    }
  });
});
