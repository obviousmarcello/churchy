import { cache } from "react";
import { ANONYMOUS_ACTOR, type Repositories } from "@churchy/contracts";
import {
  FALLBACK_SITE_CONFIG,
  siteConfigForOrganization,
  siteConfigForTenant,
  type SiteConfig,
} from "@/lib/site-config";
import { getDraftSite } from "@/server/draft-site";
import { DRAFT_TENANT_ID } from "@/server/site-builder/draft-site";
import { demoStateFrom, getDemoState, type CookieReader, type DemoState } from "@/server/demo";
import { repositoriesForDemo } from "@/server/repositories";
import { entitlements } from "@/lib/plans/entitlements";
import { blockedHostsFor, type PublicSiteState } from "@/lib/public-site-redirect";
import { requestContextFrom, type RequestContext } from "@/server/session";

/**
 * The site config of a request context, read through the repository interfaces (contract first):
 *
 * - a church: `tenants.current` — its denomination, term overrides, name and theme;
 * - the diocese: `organizations.current` — the organization's own denomination preset and name
 *   (`siteConfigForOrganization`);
 * - a tenant id the data does not know: `FALLBACK_SITE_CONFIG`.
 *
 * Public data, so it is read as an anonymous visitor whoever is signed in.
 */
export async function resolveSiteConfig(
  repos: Pick<Repositories, "tenants" | "organizations">,
  context: RequestContext,
): Promise<SiteConfig> {
  if (context.tenantId !== undefined) {
    const tenant = await repos.tenants.current({
      tenantId: context.tenantId,
      actor: ANONYMOUS_ACTOR,
    });
    return tenant ? siteConfigForTenant(tenant) : FALLBACK_SITE_CONFIG;
  }
  const org = await repos.organizations.current({ orgId: context.orgId, actor: ANONYMOUS_ACTOR });
  return siteConfigForOrganization(org);
}

function siteConfigForDemo(demo: DemoState | null): Promise<SiteConfig> {
  return resolveSiteConfig(repositoriesForDemo(demo), requestContextFrom(demo));
}

/**
 * The site config of the current request: the church (or diocese) `getRequestContext()` names,
 * from the visitor's own demo data in demo mode. Once per request.
 */
export const getSiteConfig = cache(async (): Promise<SiteConfig> => {
  // A generated demo site renders with its own church's name, theme and terms.
  const draft = await getDraftSite();
  if (draft) return resolveSiteConfig(draft.repos, { tenantId: DRAFT_TENANT_ID });
  return siteConfigForDemo(await getDemoState());
});

/** `getSiteConfig()` for the proxy, which has the request's cookies but no `next/headers`. */
export function siteConfigForRequest(
  cookie: CookieReader,
  siteTenantId?: string,
): Promise<SiteConfig> {
  return siteConfigForDemo(demoStateFrom(cookie, siteTenantId));
}

/**
 * Whether a demo church (`/demo/<slug>`) has a public site, and where its own site is, for the
 * proxy (which answers the public host of a Munkatér-only church with a redirect). Read as an
 * anonymous visitor; `null` for an unknown church.
 */
export async function publicSiteStateForRequest(
  cookie: CookieReader,
  siteTenantId: string,
): Promise<PublicSiteState | null> {
  const repos = repositoriesForDemo(demoStateFrom(cookie, siteTenantId));
  const ctx = { tenantId: siteTenantId, actor: ANONYMOUS_ACTOR };
  const tenant = await repos.tenants.current(ctx);
  if (tenant === null) return null;
  const ent = entitlements(await repos.billing.getEntitlementSources(ctx));
  return {
    publicSite: ent.publicSite,
    externalSiteUrl: tenant.siteConfig.externalSiteUrl,
    blocked: blockedHostsFor({
      slug: tenant.slug,
      publicBaseDomain: process.env["PUBLIC_BASE_DOMAIN"],
      appBaseDomain: process.env["APP_BASE_DOMAIN"],
    }),
  };
}
