import { createRateLimiter, type RateLimiter } from "@/lib/requests/rate-limit";
import { clientAddress, limiterKey } from "@/server/request-limiter";
import { publicBuilderRuntime } from "@/server/site-builder-public";
import { draftToSiteContent, type DraftSiteContent } from "@/server/site-builder/draft-site";
import { hashDraftToken, isDraftToken } from "@/server/site-builder/public/token";

/**
 * Hosting of the generated demo website (`/piszkozat/<token>/weboldal/…`, SDD ADR-21 note).
 *
 * The proxy resolves the draft from the secret URL (like it resolves a church from `/demo/<slug>`),
 * marks the request with `SITE_BASE_HEADER` and `SITE_DRAFT_HEADER` and rewrites it to the normal
 * public route. From there the repository seam does the rest: `getRequestRepositories()`,
 * `getRequestContext()` and `getSiteConfig()` see the draft header and answer from the draft's own
 * in-memory data instead of a demo session or the default church. Nothing is written anywhere: the
 * draft is read through the public draft store, converted (`server/site-builder/draft-site.ts`) and
 * kept in a short-lived, bounded memory cache.
 */

/** How long a converted site is reused. Short: a deleted draft disappears quickly. */
export const DRAFT_SITE_TTL_MS = 60_000;
/** A miss (unknown or expired token) is remembered even more briefly, so probing stays cheap. */
export const DRAFT_SITE_MISS_TTL_MS = 10_000;
/** Converted sites kept in memory; beyond this the oldest is dropped. */
export const DRAFT_SITE_CACHE_SIZE = 200;

interface Entry {
  /** The converted site, or null when the token matches no live draft. */
  readonly content: DraftSiteContent | null;
  /** Epoch ms after which the entry is not used any more. */
  readonly validUntil: number;
}

type Shared = { __draftSiteCache?: Map<string, Entry>; __draftSiteLimiter?: RateLimiter };
const shared = () => globalThis as Shared;
const entries = (): Map<string, Entry> => (shared().__draftSiteCache ??= new Map());

/**
 * The converted site for a token, or null when the token is malformed, unknown, expired or the
 * public builder is off. Never throws for a bad token. Cached per token hash (the token itself is
 * never a cache key and never logged).
 */
export async function loadDraftSite(
  token: string,
  now: Date = new Date(),
): Promise<DraftSiteContent | null> {
  if (!isDraftToken(token)) return null;
  const runtime = publicBuilderRuntime();
  if (!runtime) return null;
  const key = hashDraftToken(token);
  const cache = entries();
  const hit = cache.get(key);
  if (hit && hit.validUntil > now.getTime()) return hit.content;

  const draft = await runtime.store.getByTokenHash(key, now);
  let entry: Entry;
  if (draft === null) {
    entry = { content: null, validUntil: now.getTime() + DRAFT_SITE_MISS_TTL_MS };
  } else {
    // Never outlives the draft itself.
    const expiresAt = new Date(draft.meta.expiresAt).getTime();
    const validUntil = Math.min(
      now.getTime() + DRAFT_SITE_TTL_MS,
      Number.isNaN(expiresAt) ? now.getTime() : expiresAt,
    );
    entry = { content: draftToSiteContent(draft, now), validUntil };
  }
  cache.delete(key);
  cache.set(key, entry);
  // Bounded: drop expired entries first, then the oldest.
  if (cache.size > DRAFT_SITE_CACHE_SIZE) {
    for (const [k, e] of cache) {
      if (e.validUntil <= now.getTime()) cache.delete(k);
    }
    for (const k of cache.keys()) {
      if (cache.size <= DRAFT_SITE_CACHE_SIZE) break;
      cache.delete(k);
    }
  }
  return entry.content;
}

/** Empties the cache (tests). */
export function clearDraftSiteCache(): void {
  entries().clear();
}

/** At most 120 requests a minute per visitor address (hashed), a cheap guard for read-only routes. */
export const DRAFT_SITE_REQUESTS_PER_MINUTE = 120;

/** Whether this request may go on; false once the visitor exceeded the limit. */
export function allowDraftSiteRequest(
  requestHeaders: { get(name: string): string | null },
  nowMs: number = Date.now(),
): boolean {
  const limiter = (shared().__draftSiteLimiter ??= createRateLimiter(
    DRAFT_SITE_REQUESTS_PER_MINUTE,
    60_000,
  ));
  return limiter.take(limiterKey("draft-site", clientAddress(requestHeaders)), nowMs);
}
