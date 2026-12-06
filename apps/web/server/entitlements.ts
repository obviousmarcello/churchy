import { cache } from "react";
import type { Ctx } from "@churchy/contracts";
import { entitlements, type Entitlements } from "@/lib/plans/entitlements";
import { getEntitlementsRow, platformDbEnabled } from "@/server/platform-db";
import { getPublicCtx } from "@/server/public-site";
import { getRequestRepositories } from "@/server/repositories";
import { DRAFT_TENANT_ID } from "@/server/site-builder/draft-site";

/**
 * Reads the plan sources of a church and merges them with `entitlements()` (D-87, SDD §19.1). Kept
 * apart from `server/plans.ts` so the public site loader can use it without an import cycle.
 */

/** The entitlements of the church `ctx` names. */
export async function entitlementsFor(ctx: Ctx): Promise<Entitlements> {
  // Plans and subscriptions are platform tables the tenant role cannot read: with a platform
  // database configured they come through the platform role (SDD §4.2); demo and Phase A use the
  // repository (mock billing).
  // The virtual church of a generated demo site has no row in the platform database.
  if (ctx.tenantId !== undefined && ctx.tenantId !== DRAFT_TENANT_ID && platformDbEnabled()) {
    const sources = await getEntitlementsRow(ctx.tenantId);
    if (sources !== null) return entitlements(sources);
  }
  const repos = await getRequestRepositories();
  return entitlements(await repos.billing.getEntitlementSources(ctx));
}

/** The entitlements of the request's church (once per request). */
export const getRequestEntitlements = cache(async (): Promise<Entitlements> =>
  entitlementsFor(await getPublicCtx()),
);
