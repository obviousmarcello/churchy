// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { publicBuilderRuntime } from "@/server/site-builder-public";
import type { SiteDraft } from "@/server/site-builder/draft-schema";
import { hashDraftToken, newDraftToken } from "@/server/site-builder/public/token";
import {
  DRAFT_SITE_CACHE_SIZE,
  DRAFT_SITE_MISS_TTL_MS,
  DRAFT_SITE_REQUESTS_PER_MINUTE,
  DRAFT_SITE_TTL_MS,
  allowDraftSiteRequest,
  clearDraftSiteCache,
  loadDraftSite,
} from "./draft-site-load";

const NOW = new Date("2026-11-29T10:00:00.000Z");
const HOUR = 3_600_000;

function draft(expiresInMs = 24 * HOUR, name = "Mintavárosi Egyházközség"): SiteDraft {
  return {
    version: 1,
    meta: {
      sourceUrl: "https://pelda.example.hu/",
      createdAt: NOW.toISOString(),
      expiresAt: new Date(NOW.getTime() + expiresInMs).toISOString(),
      operatorId: "op",
      consent: { confirmed: true, statement: "x", at: NOW.toISOString() },
      consentNote: null,
      model: null,
      usage: { pages: 1, images: 0, bytes: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 },
    },
    church: {
      name: { value: name, confidence: 1, sourceUrl: "https://x.example/" },
      shortName: { value: "Mintaváros", confidence: 1 },
      tagline: null,
      denomination: { value: "ref", confidence: 1 },
      welcome: null,
    },
    theme: { primary: null, source: "none" },
    contact: { email: null, phone: null, address: null },
    locations: [],
    serviceTimes: [],
    pages: [],
    posts: [],
    announcements: [],
    images: [],
    warnings: [],
  } as SiteDraft;
}

async function store(d: SiteDraft, token = newDraftToken()) {
  const runtime = publicBuilderRuntime()!;
  await runtime.store.create(d, { tokenHash: hashDraftToken(token), ipHash: "a".repeat(32) });
  return token;
}

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "1");
  clearDraftSiteCache();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("loadDraftSite", () => {
  it("converts the draft of a live token", async () => {
    const token = await store(draft());
    const site = await loadDraftSite(token, NOW);
    expect(site?.tenant.name).toBe("Mintavárosi Egyházközség");
    expect(site?.sourceHost).toBe("pelda.example.hu");
  });

  it("is null for malformed tokens without asking the store", async () => {
    const spy = vi.spyOn(publicBuilderRuntime()!.store, "getByTokenHash");
    for (const bad of [
      "",
      "x",
      "nincs-ilyen",
      "A".repeat(21),
      "A".repeat(23),
      `${"A".repeat(21)}!`,
    ]) {
      expect(await loadDraftSite(bad, NOW)).toBeNull();
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("is null for an unknown token", async () => {
    expect(await loadDraftSite("A".repeat(22), NOW)).toBeNull();
  });

  it("is null once the draft expired or was deleted, even from the cache", async () => {
    const token = await store(draft(2 * HOUR));
    expect(await loadDraftSite(token, NOW)).not.toBeNull();
    // Past the draft's own expiry the cached copy is not used: the store says it is gone.
    const later = new Date(NOW.getTime() + 3 * HOUR);
    expect(await loadDraftSite(token, later)).toBeNull();
  });

  it("never outlives the draft: the cache entry ends at the draft's expiry", async () => {
    const token = await store(draft(20_000));
    const spy = vi.spyOn(publicBuilderRuntime()!.store, "getByTokenHash");
    await loadDraftSite(token, NOW);
    await loadDraftSite(token, new Date(NOW.getTime() + 10_000));
    expect(spy).toHaveBeenCalledTimes(1);
    // 25 s later the draft is expired (and the TTL has not ended): the store is asked again.
    expect(await loadDraftSite(token, new Date(NOW.getTime() + 25_000))).toBeNull();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("caches briefly per token hash and reconverts after the TTL", async () => {
    const token = await store(draft());
    const spy = vi.spyOn(publicBuilderRuntime()!.store, "getByTokenHash");
    const first = await loadDraftSite(token, NOW);
    expect(await loadDraftSite(token, new Date(NOW.getTime() + DRAFT_SITE_TTL_MS - 1))).toBe(first);
    expect(spy).toHaveBeenCalledTimes(1);
    const again = await loadDraftSite(token, new Date(NOW.getTime() + DRAFT_SITE_TTL_MS + 1));
    expect(again).not.toBe(first);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("asks the store with the token hash only, never the token", async () => {
    const token = await store(draft());
    const spy = vi.spyOn(publicBuilderRuntime()!.store, "getByTokenHash");
    await loadDraftSite(token, NOW);
    expect(spy.mock.calls[0]![0]).toBe(hashDraftToken(token));
    expect(JSON.stringify(spy.mock.calls)).not.toContain(token);
  });

  it("remembers a miss only briefly, so probing is cheap and a new draft shows up", async () => {
    const token = newDraftToken();
    const spy = vi.spyOn(publicBuilderRuntime()!.store, "getByTokenHash");
    expect(await loadDraftSite(token, NOW)).toBeNull();
    expect(await loadDraftSite(token, new Date(NOW.getTime() + 1_000))).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
    await store(draft(), token);
    expect(
      await loadDraftSite(token, new Date(NOW.getTime() + DRAFT_SITE_MISS_TTL_MS + 1)),
    ).not.toBeNull();
  });

  it("is null when the public builder is off", async () => {
    const token = await store(draft());
    vi.stubEnv("DEMO_MODE", "0");
    expect(await loadDraftSite(token, NOW)).toBeNull();
  });

  it("keeps a bounded number of sites in memory", async () => {
    const tokens: string[] = [];
    for (let i = 0; i < DRAFT_SITE_CACHE_SIZE + 25; i++) {
      tokens.push(await store(draft(24 * HOUR, `Egyház ${i}`)));
    }
    for (const token of tokens) await loadDraftSite(token, NOW);
    const cache = (globalThis as { __draftSiteCache?: Map<string, unknown> }).__draftSiteCache!;
    expect(cache.size).toBeLessThanOrEqual(DRAFT_SITE_CACHE_SIZE);
    // The newest are still served from memory.
    const spy = vi.spyOn(publicBuilderRuntime()!.store, "getByTokenHash");
    await loadDraftSite(tokens.at(-1)!, NOW);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("allowDraftSiteRequest", () => {
  const from = (ip: string) => ({
    get: (name: string) => (name === "x-forwarded-for" ? ip : null),
  });

  it("allows 120 requests a minute per visitor and then refuses", () => {
    const ip = from("203.0.113.7");
    for (let i = 0; i < DRAFT_SITE_REQUESTS_PER_MINUTE; i++) {
      expect(allowDraftSiteRequest(ip, 1_000_000 + i)).toBe(true);
    }
    expect(allowDraftSiteRequest(ip, 1_000_500)).toBe(false);
    // Another visitor is not affected, and the window slides.
    expect(allowDraftSiteRequest(from("203.0.113.8"), 1_000_500)).toBe(true);
    expect(allowDraftSiteRequest(ip, 1_000_000 + 61_000)).toBe(true);
  });
});
