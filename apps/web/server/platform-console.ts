import type {
  Ctx,
  ModuleKey,
  Plan,
  Tenant,
  TenantSummary,
  WorkspaceModuleKey,
} from "@churchy/contracts";
import { foldForSearch, huCollator } from "@churchy/contracts";
import { effectiveConfig } from "@churchy/presets";
import { formValues } from "@/lib/admin/content-form";
import type { Entitlements } from "@/lib/plans/entitlements";
import {
  WEBSITE_MODULE_KEYS,
  WORKSPACE_MODULE_KEYS,
  applyModuleToggles,
  websiteField,
  workspaceField,
} from "@/lib/plans/modules";
import {
  operatorWebsiteRows,
  operatorWorkspaceRows,
  type OperatorModuleRow,
} from "@/lib/plans/operator-modules";
import { applyPlanChoice } from "@/server/plan-admin";
import {
  recordPlatformAudit,
  type PlatformAuditAction,
  type TenantSettingsSnapshot,
} from "@/server/platform-console-audit";
import { entitlementsFor } from "@/server/plans";
import { getRequestRepositories } from "@/server/repositories";

/**
 * Data and changes of the platform console's per-church screen (owner decision 2026-12-06, SDD
 * §4.2). Everything goes through the `tenants` and `billing` repositories with a context made for
 * the church the operator acts on (`tenantId` + the operator as actor); the church list uses the
 * platform context. The screen only ever carries identity, plan, tier, status and module state:
 * never site configuration, content or personal data. Callers have already passed `withPolicy`
 * (`platform.tenant.view` / `platform.tenant.manage`).
 */

const platformCtx = (operatorId: string): Ctx => ({
  actor: { userId: operatorId, personId: null },
});
const churchCtx = (operatorId: string, tenantId: string): Ctx => ({
  tenantId,
  actor: { userId: operatorId, personId: null },
});

// ---------------------------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------------------------

export const CHURCH_SORTS = ["name", "denomination", "plan", "tier", "status"] as const;
export type ChurchSort = (typeof CHURCH_SORTS)[number];

export interface ChurchListRow extends TenantSummary {
  readonly websitePlanName: string;
  /** `null`: the church has no Munkatér. */
  readonly workspacePlanName: string | null;
}

export interface ChurchListQuery {
  readonly q?: string;
  readonly sort?: ChurchSort;
  readonly dir?: "asc" | "desc";
}

/** The Munkatér plan a tier belongs to (plan data, never a plan key check). */
function workspacePlanOf(tier: TenantSummary["wsTier"], catalog: readonly Plan[]): Plan | null {
  if (tier === "none") return null;
  return catalog.find((p) => p.kind === "workspace" && p.entitlements.wsTier === tier) ?? null;
}

/** All churches, filtered by `q` (name, address slug, accents and case ignored) and sorted. */
export async function listChurches(
  operatorId: string,
  query: ChurchListQuery = {},
): Promise<ChurchListRow[]> {
  const repos = await getRequestRepositories();
  const ctx = platformCtx(operatorId);
  const [all, catalog] = await Promise.all([
    repos.tenants.listAll(ctx),
    repos.billing.listPlans(ctx),
  ]);
  const planName = (key: string) => catalog.find((p) => p.key === key)?.name ?? key;
  const rows = all.map((t): ChurchListRow => ({
    ...t,
    websitePlanName: planName(t.planKey),
    workspacePlanName: workspacePlanOf(t.wsTier, catalog)?.name ?? null,
  }));
  const needle = foldForSearch((query.q ?? "").trim());
  const shown =
    needle === ""
      ? rows
      : rows.filter((r) => foldForSearch(`${r.name} ${r.slug}`).includes(needle));
  const key = query.sort ?? "name";
  const text = (r: ChurchListRow): string =>
    key === "denomination"
      ? r.denomination
      : key === "plan"
        ? r.websitePlanName
        : key === "tier"
          ? (r.workspacePlanName ?? "")
          : key === "status"
            ? r.status
            : r.name;
  const sign = query.dir === "desc" ? -1 : 1;
  return [...shown].sort(
    (a, b) => sign * huCollator.compare(text(a), text(b)) || huCollator.compare(a.name, b.name),
  );
}

// ---------------------------------------------------------------------------------------------
// One church
// ---------------------------------------------------------------------------------------------

export interface ChurchView {
  readonly summary: ChurchListRow;
  readonly websitePlans: readonly Plan[];
  readonly workspacePlans: readonly Plan[];
  readonly currentWebsitePlanKey: string;
  /** `null`: no Munkatér. */
  readonly currentWorkspacePlanKey: string | null;
  /** The plan comes through a diocesan deal: billing runs there, so the console does not change it. */
  readonly coveredByDeal: boolean;
  readonly website: OperatorModuleRow<ModuleKey>[];
  readonly workspace: OperatorModuleRow<WorkspaceModuleKey>[];
}

function snapshotOf(tenant: Tenant): TenantSettingsSnapshot {
  const config = effectiveConfig({
    name: tenant.name,
    denomination: tenant.denomination,
    siteConfig: tenant.siteConfig,
  });
  const overrides = tenant.siteConfig.workspaceModules;
  const modules: Partial<Record<ModuleKey, boolean>> = {};
  for (const key of WEBSITE_MODULE_KEYS) modules[key] = config.modules[key] === true;
  const workspaceModules: Partial<Record<WorkspaceModuleKey, boolean>> = {};
  for (const key of WORKSPACE_MODULE_KEYS) {
    // Same reading as the church's own switches: music modules are off until switched on.
    workspaceModules[key] = key.startsWith("ws.music.")
      ? overrides?.[key] === true
      : overrides?.[key] !== false;
  }
  return { planKey: tenant.planKey, wsTier: tenant.wsTier, modules, workspaceModules };
}

async function tenantOf(ctx: Ctx, tenantId: string): Promise<Tenant | null> {
  const repos = await getRequestRepositories();
  // The id comes from a URL: it must name an existing church before it becomes a context.
  const known = (await repos.tenants.listAll({ actor: ctx.actor })).some((t) => t.id === tenantId);
  return known ? repos.tenants.current(ctx) : null;
}

export async function getChurchView(
  operatorId: string,
  tenantId: string,
): Promise<ChurchView | null> {
  const ctx = churchCtx(operatorId, tenantId);
  const tenant = await tenantOf(ctx, tenantId);
  if (tenant === null) return null;
  const repos = await getRequestRepositories();
  const [ent, catalog] = await Promise.all([entitlementsFor(ctx), repos.billing.listPlans(ctx)]);
  const config = effectiveConfig({
    name: tenant.name,
    denomination: tenant.denomination,
    siteConfig: tenant.siteConfig,
  });
  const plans = [...catalog].sort((a, b) => a.priceMonthly - b.priceMonthly);
  const workspacePlan = workspacePlanOf(tenant.wsTier, catalog);
  return {
    summary: {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      denomination: tenant.denomination,
      status: tenant.status,
      planKey: tenant.planKey,
      wsTier: tenant.wsTier,
      launchedAt: tenant.launchedAt,
      websitePlanName: ent.websitePlanName,
      workspacePlanName: ent.workspacePlanName,
    },
    websitePlans: plans.filter((p) => p.kind === "website"),
    workspacePlans: plans.filter((p) => p.kind === "workspace"),
    currentWebsitePlanKey: tenant.planKey,
    currentWorkspacePlanKey: workspacePlan?.key ?? null,
    coveredByDeal: ent.coveredByDeal,
    website: operatorWebsiteRows(config.modules, ent),
    workspace: operatorWorkspaceRows(ent, tenant.siteConfig.workspaceModules),
  };
}

// ---------------------------------------------------------------------------------------------
// Changes (each one audit-logged)
// ---------------------------------------------------------------------------------------------

export type ConsoleOutcome = "ok" | "unchanged" | "notFound" | "notAllowed" | "covered";

const sameSnapshot = (a: TenantSettingsSnapshot, b: TenantSettingsSnapshot): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

async function audit(
  action: PlatformAuditAction,
  operatorId: string,
  tenantId: string,
  before: TenantSettingsSnapshot,
  after: TenantSettingsSnapshot,
): Promise<ConsoleOutcome> {
  if (sameSnapshot(before, after)) return "unchanged";
  await recordPlatformAudit({
    action,
    operatorId,
    tenantId,
    at: new Date().toISOString(),
    before,
    after,
  });
  return "ok";
}

/**
 * Sets the church's website plan and Munkatér plan (`"none"`: no Munkatér) with the same plan
 * catalog and `planChangeFor()` as the owner's *Csomag* page. A church whose plan a diocesan deal
 * covers is not changed here either (billing runs through the organization).
 */
export async function changeChurchPlan(
  operatorId: string,
  tenantId: string,
  choice: { websitePlanKey: string; workspacePlanKey: string },
): Promise<ConsoleOutcome> {
  const ctx = churchCtx(operatorId, tenantId);
  const tenant = await tenantOf(ctx, tenantId);
  if (tenant === null) return "notFound";
  const repos = await getRequestRepositories();
  const [ent, catalog] = await Promise.all([entitlementsFor(ctx), repos.billing.listPlans(ctx)]);
  const website = catalog.find((p) => p.key === choice.websitePlanKey && p.kind === "website");
  const workspace =
    choice.workspacePlanKey === "none"
      ? null
      : catalog.find((p) => p.key === choice.workspacePlanKey && p.kind === "workspace");
  if (website === undefined || workspace === undefined) return "notFound";
  if (ent.coveredByDeal) return "covered";
  if (workspace !== null && !website.entitlements.workspaceAllowed) return "notAllowed";

  const before = snapshotOf(tenant);
  if (website.key !== tenant.planKey) await applyPlanChoice(repos, ctx, website, catalog);
  const wantedTier = workspace?.entitlements.wsTier ?? "none";
  const afterWebsite = (await repos.tenants.current(ctx)) ?? tenant;
  if (afterWebsite.wsTier !== wantedTier) {
    if (workspace !== null) {
      await applyPlanChoice(repos, ctx, workspace, catalog);
    } else {
      await repos.tenants.update(ctx, { wsTier: "none" });
      for (const sub of await repos.billing.listSubscriptions(ctx)) {
        const kind = catalog.find((p) => p.key === sub.planKey)?.kind;
        if (kind === "workspace" && sub.status !== "cancelled") {
          await repos.billing.updateSubscription(ctx, sub.id, { status: "cancelled" });
        }
      }
    }
  }
  const after = (await repos.tenants.current(ctx)) ?? afterWebsite;
  return audit("tenant.plan.change", operatorId, tenantId, before, snapshotOf(after));
}

/** Form field names of the module switches (the same ones the church's own Modulok page uses). */
export const MODULE_FIELD_NAMES = [
  ...WEBSITE_MODULE_KEYS.map(websiteField),
  ...WORKSPACE_MODULE_KEYS.map(workspaceField),
];

/**
 * Switches the church's entitled modules on or off with `applyModuleToggles()`; modules outside the
 * plan keep what is stored (there is no override beyond the plan).
 */
export async function saveChurchModules(
  operatorId: string,
  tenantId: string,
  form: FormData,
): Promise<ConsoleOutcome> {
  const ctx = churchCtx(operatorId, tenantId);
  const tenant = await tenantOf(ctx, tenantId);
  if (tenant === null) return "notFound";
  const repos = await getRequestRepositories();
  const ent: Entitlements = await entitlementsFor(ctx);
  const next = applyModuleToggles(tenant.siteConfig, formValues(form, MODULE_FIELD_NAMES), ent);
  const saved = await repos.tenants.updateSiteConfig(ctx, next);
  return audit(
    "tenant.modules.change",
    operatorId,
    tenantId,
    snapshotOf(tenant),
    snapshotOf(saved),
  );
}
