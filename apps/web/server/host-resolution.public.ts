import { entitlements } from "@/lib/plans/entitlements";
import {
  blockedHostsFor,
  publicSiteDecision,
  type PublicSiteDecision,
} from "@/lib/public-site-redirect";
import { getEntitlementsRow, getPlatformDb, resolveHost } from "@/server/platform-db";

/**
 * Host → what the church's public host answers (SDD §4.1), for the proxy in production: the
 * neutral `<slug>.<PUBLIC_BASE_DOMAIN>` and verified custom domains resolve to a church (`kind
 * "public"`); when its plan has no public site (Munkatér-only) the answer is the redirect to the
 * church's own website, or a 404 without one. Any other host (app hosts, the platform console,
 * unknown hosts) and any church with a public site are `serve`.
 *
 * The plan and the address are cached for 60 s per church, like the host itself (SDD §4.1): a plan
 * change reaches the public host within a minute. Read through the platform role (no tenant
 * context yet); only the one `site_config` key is selected.
 */

const TTL_MS = 60_000;
const MAX_ENTRIES = 1000;
const cache = new Map<string, { until: number; decision: PublicSiteDecision }>();

async function decisionFor(tenantId: string, slug: string): Promise<PublicSiteDecision> {
  const now = Date.now();
  const hit = cache.get(tenantId);
  if (hit !== undefined && hit.until > now) return hit.decision;
  const sources = await getEntitlementsRow(tenantId);
  let decision: PublicSiteDecision = { kind: "serve" };
  if (sources !== null) {
    const publicSite = entitlements(sources).publicSite;
    let externalSiteUrl: string | undefined;
    let customDomains: string[] = [];
    if (!publicSite) {
      const db = await getPlatformDb();
      const row = (
        await db.query<{ url: string | null }>(
          "select site_config ->> 'externalSiteUrl' as url from tenants where id = $1",
          [tenantId],
        )
      ).rows[0];
      externalSiteUrl = row?.url ?? undefined;
      customDomains = (
        await db.query<{ hostname: string }>("select hostname from domains where tenant_id = $1", [
          tenantId,
        ])
      ).rows.map((r) => r.hostname);
    }
    decision = publicSiteDecision({
      publicSite,
      externalSiteUrl,
      blocked: blockedHostsFor({
        slug,
        customDomains,
        publicBaseDomain: process.env["PUBLIC_BASE_DOMAIN"],
        appBaseDomain: process.env["APP_BASE_DOMAIN"],
      }),
    });
  }
  if (cache.size >= MAX_ENTRIES) cache.clear();
  cache.set(tenantId, { until: now + TTL_MS, decision });
  return decision;
}

/** The decision for a request host; `serve` for everything that is not a church's public host. */
export async function publicHostDecision(host: string | null): Promise<PublicSiteDecision> {
  if (host === null) return { kind: "serve" };
  const resolved = await resolveHost(host);
  if (resolved.kind !== "public") return { kind: "serve" };
  return decisionFor(resolved.tenantId, resolved.slug);
}

/** Test seam: forget the cached decisions. */
export function clearPublicHostCache(): void {
  cache.clear();
}
