import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { huCollator } from "@churchy/contracts";
import { tenantActor } from "@churchy/policy";
import type { Repositories } from "@churchy/contracts";
import { demoDirectory, repositoriesFor } from "@/server/data-adapters";
import {
  changeChurchPlan,
  getChurchView,
  listChurches,
  saveChurchModules,
} from "./platform-console";
import { platformAuditEntries, resetPlatformAuditForTests } from "./platform-console-audit";
import { saveChurchModulesAction, saveChurchPlanAction } from "./platform-console-actions";
import { resetActorResolver, setActorResolver } from "./session";

/*
 * The platform console's per-church screen (owner decision 2026-12-06): list, plan and tier,
 * module state and switches, all audit-logged, none of it reachable for a church's own people.
 * The churches are the demo's (mock repositories); the plan catalog is the platform's.
 */

vi.mock("server-only", () => ({}));
vi.mock("@/i18n/server", () => ({ getT: async () => (key: string) => key }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}));

const OPERATOR = "operator-1";
const churches = demoDirectory().contexts.filter((c) => c.kind === "tenant");
// Every test gets its own copy of the demo data (a demo session of its own).
let sessions = 0;
let repos: Repositories;
vi.mock("@/server/repositories", () => ({ getRequestRepositories: async () => repos }));

// A: a church the console may change (no diocesan deal); B: another one; C: covered by a deal.
let A = "";
let B = "";
let covered: string | undefined;

const formOf = (values: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(values)) form.set(k, v);
  return form;
};

beforeEach(async () => {
  resetPlatformAuditForTests();
  sessions += 1;
  repos = repositoriesFor(`platform-console-test-${sessions}`);
  const views = await Promise.all(churches.map((c) => getChurchView(OPERATOR, c.id)));
  const open = views.filter((v) => v !== null && !v.coveredByDeal);
  A = open[0]!.summary.id;
  B = open[1]!.summary.id;
  covered = views.find((v) => v !== null && v.coveredByDeal)?.summary.id;
});
afterEach(() => resetActorResolver());

describe("the church list", () => {
  it("lists every church by Hungarian collation, without site configuration", async () => {
    const rows = await listChurches(OPERATOR);
    expect(rows.length).toBeGreaterThanOrEqual(3);
    const names = rows.map((r) => r.name);
    expect([...names].sort(huCollator.compare)).toEqual(names);
    for (const row of rows) {
      expect(row).not.toHaveProperty("siteConfig");
      expect(row.websitePlanName).not.toBe("");
    }
  });

  it("searches by name or web address, ignoring accents and case", async () => {
    const [first] = await listChurches(OPERATOR);
    const folded = first!.name
      .toUpperCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "");
    const hit = await listChurches(OPERATOR, { q: folded });
    expect(hit.map((r) => r.id)).toContain(first!.id);
    expect(await listChurches(OPERATOR, { q: "nincs-ilyen-egyhaz-xyz" })).toEqual([]);
  });

  it("sorts descending when asked", async () => {
    const asc = (await listChurches(OPERATOR)).map((r) => r.id);
    const desc = (await listChurches(OPERATOR, { dir: "desc" })).map((r) => r.id);
    expect(desc).toEqual([...asc].reverse());
  });
});

describe("plan change", () => {
  it("changes only the named church and audit-logs before and after", async () => {
    const before = await getChurchView(OPERATOR, A);
    const otherBefore = await getChurchView(OPERATOR, B);
    expect(before!.currentWebsitePlanKey).not.toBe("ingyenes");

    expect(
      await changeChurchPlan(OPERATOR, A, { websitePlanKey: "ingyenes", workspacePlanKey: "none" }),
    ).toBe("ok");

    const after = await getChurchView(OPERATOR, A);
    expect(after!.currentWebsitePlanKey).toBe("ingyenes");
    expect(after!.currentWorkspacePlanKey).toBeNull();
    expect(after!.workspace.every((r) => !r.entitled && !r.effective)).toBe(true);
    // The other church is untouched.
    const other = await getChurchView(OPERATOR, B);
    expect(other!.currentWebsitePlanKey).toBe(otherBefore!.currentWebsitePlanKey);
    expect(other!.currentWorkspacePlanKey).toBe(otherBefore!.currentWorkspacePlanKey);

    const [entry, ...rest] = platformAuditEntries();
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({
      action: "tenant.plan.change",
      operatorId: OPERATOR,
      tenantId: A,
    });
    expect(entry!.before.planKey).toBe(before!.currentWebsitePlanKey);
    expect(entry!.after).toMatchObject({ planKey: "ingyenes", wsTier: "none" });
    expect(Date.parse(entry!.at)).not.toBeNaN();
    // No personal data beyond the operator's id: only plan, tier and module maps.
    expect(Object.keys(entry!).sort()).toEqual(
      ["action", "after", "at", "before", "operatorId", "tenantId"].sort(),
    );
  });

  it("does not audit-log a change that changes nothing, and refuses a Munkatér on a free plan", async () => {
    const view = (await getChurchView(OPERATOR, A))!;
    expect(
      await changeChurchPlan(OPERATOR, A, {
        websitePlanKey: view.currentWebsitePlanKey,
        workspacePlanKey: view.currentWorkspacePlanKey ?? "none",
      }),
    ).toBe("unchanged");
    const workspace = view.workspacePlans[0]!.key;
    expect(
      await changeChurchPlan(OPERATOR, A, {
        websitePlanKey: "ingyenes",
        workspacePlanKey: workspace,
      }),
    ).toBe("notAllowed");
    expect(
      await changeChurchPlan(OPERATOR, A, { websitePlanKey: "nincs", workspacePlanKey: "none" }),
    ).toBe("notFound");
    expect(platformAuditEntries()).toEqual([]);
  });

  it("does not change a church whose plan a diocesan deal covers", async () => {
    if (covered === undefined) return;
    expect(
      await changeChurchPlan(OPERATOR, covered, {
        websitePlanKey: "ingyenes",
        workspacePlanKey: "none",
      }),
    ).toBe("covered");
    expect(platformAuditEntries()).toEqual([]);
  });

  it("answers notFound for a church that does not exist", async () => {
    expect(await getChurchView(OPERATOR, "no-such-church")).toBeNull();
    expect(
      await changeChurchPlan(OPERATOR, "no-such-church", {
        websitePlanKey: "ingyenes",
        workspacePlanKey: "none",
      }),
    ).toBe("notFound");
  });
});

describe("module switches", () => {
  it("switches an entitled module off for one church only and audit-logs it", async () => {
    const before = (await getChurchView(OPERATOR, A))!;
    const row = before.workspace.find((r) => r.key === "ws.rooms")!;
    expect(row).toMatchObject({ entitled: true, effective: true });

    // Every entitled module stays on except rooms.
    const values: Record<string, string> = {};
    for (const r of before.website) if (r.entitled && r.switchedOn) values[`m_${r.key}`] = "on";
    for (const r of before.workspace) {
      if (r.entitled && r.switchedOn && r.key !== "ws.rooms") values[`w_${r.key}`] = "on";
    }
    expect(await saveChurchModules(OPERATOR, A, formOf(values))).toBe("ok");

    const after = (await getChurchView(OPERATOR, A))!;
    expect(after.workspace.find((r) => r.key === "ws.rooms")).toMatchObject({
      entitled: true,
      switchedOn: false,
      effective: false,
    });
    const other = (await getChurchView(OPERATOR, B))!;
    expect(other.workspace.find((r) => r.key === "ws.rooms")!.effective).toBe(true);

    const [entry] = platformAuditEntries(A);
    expect(entry).toMatchObject({ action: "tenant.modules.change", operatorId: OPERATOR });
    expect(entry!.before.workspaceModules["ws.rooms"]).toBe(true);
    expect(entry!.after.workspaceModules["ws.rooms"]).toBe(false);

    // Saving the same state again is not a change.
    expect(await saveChurchModules(OPERATOR, A, formOf(values))).toBe("unchanged");
    expect(platformAuditEntries(A)).toHaveLength(1);
  });

  it("keeps a module outside the plan locked: the form cannot switch it on", async () => {
    await changeChurchPlan(OPERATOR, A, { websitePlanKey: "ingyenes", workspacePlanKey: "none" });
    const free = (await getChurchView(OPERATOR, A))!;
    const locked = free.workspace.filter((r) => !r.entitled);
    expect(locked.length).toBeGreaterThan(0);
    const values = Object.fromEntries(locked.map((r) => [`w_${r.key}`, "on"]));
    await saveChurchModules(OPERATOR, A, formOf(values));
    const after = (await getChurchView(OPERATOR, A))!;
    expect(after.workspace.filter((r) => !r.entitled).every((r) => !r.effective)).toBe(true);
  });

  it("shows the music parent rule: a child on under a parent that is off is not effective", async () => {
    const view = (await getChurchView(OPERATOR, A))!;
    const child = view.workspace.find((r) => r.key === "ws.music.sheet");
    if (child === undefined || !child.entitled) return;
    const values = { "w_ws.music.sheet": "on" };
    await saveChurchModules(OPERATOR, A, formOf(values));
    const after = (await getChurchView(OPERATOR, A))!;
    const row = after.workspace.find((r) => r.key === "ws.music.sheet")!;
    expect(row).toMatchObject({ switchedOn: true, parent: "ws.music.songs", parentOn: false });
    expect(row.effective).toBe(false);
  });
});

describe("who may use the console actions", () => {
  const owner = tenantActor({
    tenantId: A,
    userId: "u-owner",
    personId: "p-owner",
    websiteRoles: ["owner"],
    workspaceRoles: [],
  });

  it("denies a church owner (403/404) and changes nothing", async () => {
    setActorResolver(async () => owner);
    const before = (await getChurchView(OPERATOR, A))!.currentWebsitePlanKey;
    const plan = await saveChurchPlanAction(
      A,
      formOf({ websitePlan: "ingyenes", workspacePlan: "none" }),
    );
    const modules = await saveChurchModulesAction(A, formOf({}));
    expect(plan).toMatchObject({ ok: false });
    expect([403, 404]).toContain((plan as { status: number }).status);
    expect(modules).toMatchObject({ ok: false });
    expect((await getChurchView(OPERATOR, A))!.currentWebsitePlanKey).toBe(before);
    expect(platformAuditEntries()).toEqual([]);
  });

  it("lets the platform operator through, as that operator", async () => {
    setActorResolver(async () => ({ kind: "platform", userId: OPERATOR }));
    const result = await saveChurchPlanAction(
      B,
      formOf({ websitePlan: "ingyenes", workspacePlan: "none" }),
    );
    expect(result).toEqual({ ok: true, value: "ok" });
    expect(platformAuditEntries(B)[0]).toMatchObject({ operatorId: OPERATOR });
  });
});
