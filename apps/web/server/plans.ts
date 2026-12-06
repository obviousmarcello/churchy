import { cache } from "react";
import { notFound } from "next/navigation";
import type { ModuleKey } from "@churchy/contracts";
import type { Entitlements } from "@/lib/plans/entitlements";
import { entitlementsFor } from "@/server/entitlements";
import { getEnabledPublicModules, getPublicSite } from "@/server/public-seo";

export { entitlementsFor, getEnabledPublicModules };

/**
 * Server side of plans & entitlements (D-87): reads the plan sources through `BillingRepo` and
 * merges them with `entitlements()`. Every feature gate (module registry, domain, quota,
 * invitations, workspace tiers) goes through here; nothing else looks at plan keys.
 */

/** The entitlements of the request's church as a public visitor sees the site. */
export const getPublicEntitlements = cache(async (): Promise<Entitlements | null> => {
  const site = await getPublicSite();
  return site === null ? null : entitlementsFor(site.ctx);
});

/** 404 unless the website module is on: the nav hides it and the route must not work either. */
export async function requirePublicModule(key: ModuleKey): Promise<void> {
  if (!(await getEnabledPublicModules()).has(key)) notFound();
}
