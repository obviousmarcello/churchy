import { ExternalSiteUrlSchema } from "@churchy/contracts";

/**
 * What a church's public host answers when its plan has no public site (Munkatér-only plan,
 * SDD §4.1, §19.1). Pure: the proxy (`proxy.ts`) and the public-site gates both use it.
 *
 * - A church URL is set: 302 to it. 302, not 301, so the church can change the address later and
 *   browsers do not remember the old one.
 * - No URL: a minimal 404, never the Churchy site.
 * - A plan with a public site: serve as usual.
 */
export type PublicSiteDecision =
  | { readonly kind: "serve" }
  | { readonly kind: "redirect"; readonly location: string; readonly status: 302 }
  | { readonly kind: "notFound" };

/** Hosts an external address must not point to (it would redirect back to Churchy: a loop). */
export interface BlockedHosts {
  /** Whole host names: the church's neutral host and its custom domains. */
  readonly exact: readonly string[];
  /** Domains with everything under them: the app domain (`*.churchy.hu`). */
  readonly under: readonly string[];
}

const DEFAULT_APP_BASE = "churchy.hu";

/** The hosts of a church that its own-website address must not use. */
export function blockedHostsFor(input: {
  slug: string;
  customDomains?: readonly string[];
  publicBaseDomain?: string | undefined;
  appBaseDomain?: string | undefined;
}): BlockedHosts {
  const publicBase = input.publicBaseDomain?.trim().toLowerCase();
  const custom = (input.customDomains ?? []).map((h) => h.toLowerCase());
  return {
    exact: [
      ...(publicBase && input.slug ? [`${input.slug.toLowerCase()}.${publicBase}`] : []),
      ...custom,
      ...custom.map((h) => (h.startsWith("www.") ? h.slice(4) : `www.${h}`)),
    ],
    under: [input.appBaseDomain?.trim().toLowerCase() || DEFAULT_APP_BASE],
  };
}

/** Whether the address points to one of the blocked hosts. Unparseable addresses count as blocked. */
export function isBlockedHost(url: string, blocked: BlockedHosts): boolean {
  if (!URL.canParse(url)) return true;
  const host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  return (
    blocked.exact.includes(host) ||
    blocked.under.some((base) => host === base || host.endsWith(`.${base}`))
  );
}

export interface PublicSiteState {
  /** Hosts the address must not use; a stored address on one of them is a 404, not a loop. */
  readonly blocked?: BlockedHosts;
  /** `entitlements().publicSite`. */
  readonly publicSite: boolean;
  /** `tenant.siteConfig.externalSiteUrl`. */
  readonly externalSiteUrl: string | undefined;
}

/** The decision for every request to the church's public host (pages, feeds, sitemap, forms). */
export function publicSiteDecision(state: PublicSiteState): PublicSiteDecision {
  if (state.publicSite) return { kind: "serve" };
  const parsed = ExternalSiteUrlSchema.safeParse(state.externalSiteUrl);
  if (parsed.success && state.blocked && isBlockedHost(parsed.data, state.blocked)) {
    return { kind: "notFound" };
  }
  return parsed.success
    ? { kind: "redirect", location: parsed.data, status: 302 }
    : { kind: "notFound" };
}

/** The response of a decision other than `serve`: no cookies, no body, never indexed. */
export function publicSiteResponse(
  decision: Exclude<PublicSiteDecision, { kind: "serve" }>,
): Response {
  const headers: Record<string, string> = {
    "cache-control": "no-store",
    "x-robots-tag": "noindex",
  };
  if (decision.kind === "redirect") {
    headers["location"] = decision.location;
    return new Response(null, { status: decision.status, headers });
  }
  headers["content-type"] = "text/plain; charset=utf-8";
  return new Response("404", { status: 404, headers });
}

export type ExternalUrlResult =
  | { readonly ok: true; readonly url: string | null }
  | { readonly ok: false; readonly reason?: "own-host" };

/**
 * Validates the external website address typed in the settings: empty clears it, otherwise https
 * only, no user name or password. The Hungarian message is the caller's (`admin.externalSite`).
 */
export function parseExternalSiteUrl(input: string, blocked?: BlockedHosts): ExternalUrlResult {
  const value = input.trim();
  if (value === "") return { ok: true, url: null };
  const parsed = ExternalSiteUrlSchema.safeParse(value);
  if (!parsed.success) return { ok: false };
  if (blocked && isBlockedHost(parsed.data, blocked)) return { ok: false, reason: "own-host" };
  return { ok: true, url: parsed.data };
}
