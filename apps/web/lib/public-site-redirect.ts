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

export interface PublicSiteState {
  /** `entitlements().publicSite`. */
  readonly publicSite: boolean;
  /** `tenant.siteConfig.externalSiteUrl`. */
  readonly externalSiteUrl: string | undefined;
}

/** The decision for every request to the church's public host (pages, feeds, sitemap, forms). */
export function publicSiteDecision(state: PublicSiteState): PublicSiteDecision {
  if (state.publicSite) return { kind: "serve" };
  const parsed = ExternalSiteUrlSchema.safeParse(state.externalSiteUrl);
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
  { readonly ok: true; readonly url: string | null } | { readonly ok: false };

/**
 * Validates the external website address typed in the settings: empty clears it, otherwise https
 * only, no user name or password. The Hungarian message is the caller's (`admin.externalSite`).
 */
export function parseExternalSiteUrl(input: string): ExternalUrlResult {
  const value = input.trim();
  if (value === "") return { ok: true, url: null };
  const parsed = ExternalSiteUrlSchema.safeParse(value);
  return parsed.success ? { ok: true, url: parsed.data } : { ok: false };
}
