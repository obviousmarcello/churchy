import { cache } from "react";
import { notFound } from "next/navigation";
import {
  blockedHostsFor,
  publicSiteDecision,
  publicSiteResponse,
  type PublicSiteDecision,
} from "@/lib/public-site-redirect";
import { getRequestEntitlements } from "@/server/entitlements";
import { getPublicSite } from "@/server/public-seo";

/**
 * Whether the request's church has a public site on Churchy (`entitlements().publicSite`, the
 * Munkatér-only plan has none). The proxy already answers the public hosts of such a church with
 * the redirect (`proxy.ts`); these are the second line: public pages, feeds, the sitemap and
 * public forms never serve its content, whichever way the request got here. Website editing in
 * Munkatér uses `requirePublicSite()` to hide and 404.
 */

/** The decision for the request's church (once per request); `serve` without a church. */
export const getPublicSiteDecision = cache(async (): Promise<PublicSiteDecision> => {
  const [site, ent] = await Promise.all([getPublicSite(), getRequestEntitlements()]);
  if (site === null) return { kind: "serve" };
  return publicSiteDecision({
    publicSite: ent.publicSite,
    externalSiteUrl: site.tenant.siteConfig.externalSiteUrl,
    blocked: blockedHostsFor({
      slug: site.tenant.slug,
      publicBaseDomain: process.env["PUBLIC_BASE_DOMAIN"],
      appBaseDomain: process.env["APP_BASE_DOMAIN"],
    }),
  });
});

/** Whether the request's church has a public site. */
export async function publicSiteOn(): Promise<boolean> {
  return (await getPublicSiteDecision()).kind === "serve";
}

/** 404 for a church without a public site: public pages, public form actions. */
export async function requirePublicSite(): Promise<void> {
  if (!(await publicSiteOn())) notFound();
}

/** Website editing in Munkatér: 404 for a church without a public site (same answer as the nav). */
export async function requireWebsiteEditing(): Promise<void> {
  const ent = await getRequestEntitlements();
  if (!ent.publicSite) notFound();
}

/** For route handlers (sitemap, robots, feeds): the redirect / 404 response, or `null` to serve. */
export async function publicSiteGuard(): Promise<Response | null> {
  const decision = await getPublicSiteDecision();
  return decision.kind === "serve" ? null : publicSiteResponse(decision);
}
