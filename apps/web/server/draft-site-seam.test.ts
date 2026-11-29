// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const requestHeaders = vi.hoisted(() => new Headers());
const requestCookies = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  headers: async () => requestHeaders,
  cookies: async () => ({ get: (name: string) => ({ value: requestCookies.get(name) }) }),
}));

import { ANONYMOUS_ACTOR } from "@churchy/contracts";
import { getDemoState } from "@/server/demo";
import { getRequestNow } from "@/server/clock";
import { getRequestRepositories } from "@/server/repositories";
import { getActor, getRequestContext } from "@/server/session";
import { getSiteConfig } from "@/server/site-config";
import { publicBuilderRuntime } from "@/server/site-builder-public";
import { DRAFT_TENANT_ID } from "@/server/site-builder/draft-site";
import type { SiteDraft } from "@/server/site-builder/draft-schema";
import { hashDraftToken, newDraftToken } from "@/server/site-builder/public/token";
import { SITE_BASE_HEADER, SITE_DRAFT_HEADER, draftSiteBase } from "@/lib/site-base";
import { clearDraftSiteCache } from "./draft-site-load";
import { isDraftSite } from "./site-base";

/** The repository seam: a request marked with the draft header is served the draft's own data. */

const NOW = Date.now();
const draft = {
  version: 1,
  meta: {
    sourceUrl: "https://pelda.example.hu/",
    createdAt: new Date(NOW).toISOString(),
    expiresAt: new Date(NOW + 24 * 3_600_000).toISOString(),
    operatorId: "op",
    consent: { confirmed: true, statement: "x", at: new Date(NOW).toISOString() },
    consentNote: null,
    model: null,
    usage: { pages: 1, images: 0, bytes: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 },
  },
  church: {
    name: { value: "Mintavárosi Református Egyházközség", confidence: 1, sourceUrl: "https://x/" },
    shortName: { value: "Mintaváros", confidence: 1 },
    tagline: null,
    denomination: { value: "ref", confidence: 1 },
    welcome: null,
  },
  theme: { primary: "#123456", source: "meta" },
  contact: { email: null, phone: null, address: null },
  locations: [],
  serviceTimes: [],
  pages: [],
  posts: [],
  announcements: [],
  images: [],
  warnings: [],
} as unknown as SiteDraft;

let token = "";
beforeEach(async () => {
  vi.stubEnv("DEMO_MODE", "1");
  clearDraftSiteCache();
  for (const k of [...requestHeaders.keys()]) requestHeaders.delete(k);
  requestCookies.clear();
  token = newDraftToken();
  await publicBuilderRuntime()!.store.create(draft, {
    tokenHash: hashDraftToken(token),
    ipHash: "a".repeat(32),
  });
});
afterEach(() => vi.unstubAllEnvs());

function underDraftSite(t = token) {
  requestHeaders.set(SITE_DRAFT_HEADER, t);
  requestHeaders.set(SITE_BASE_HEADER, draftSiteBase(t));
}

describe("request seam under a generated demo website", () => {
  it("serves the draft's church: context, repositories and site config", async () => {
    underDraftSite();
    expect(await getRequestContext()).toEqual({ tenantId: DRAFT_TENANT_ID });
    const repos = await getRequestRepositories();
    const tenant = await repos.tenants.current({
      tenantId: DRAFT_TENANT_ID,
      actor: ANONYMOUS_ACTOR,
    });
    expect(tenant?.name).toBe("Mintavárosi Református Egyházközség");
    const config = await getSiteConfig();
    expect(config).toMatchObject({
      tenantId: DRAFT_TENANT_ID,
      name: "Mintavárosi Református Egyházközség",
      denomination: "ref",
    });
    expect(await isDraftSite()).toBe(true);
  });

  it("is no demo session: anonymous, real clock, whatever cookies the visitor sends", async () => {
    underDraftSite();
    requestCookies.set("churchy_demo_session", "x".repeat(32));
    requestCookies.set("churchy_demo", "tulajdonos");
    expect(await getDemoState()).toBeNull();
    expect(await getActor()).toEqual({ kind: "anonymous" });
    expect(Math.abs((await getRequestNow()).getTime() - Date.now())).toBeLessThan(5_000);
  });

  it("does not leak the demo churches into the draft's repositories", async () => {
    underDraftSite();
    const repos = await getRequestRepositories();
    const other = await repos.tenants.current({
      tenantId: "t-szent-tivadar",
      actor: ANONYMOUS_ACTOR,
    });
    expect(other).toBeNull();
  });

  it("is a 404 for a token without a live draft, whatever raced past the proxy", async () => {
    underDraftSite("A".repeat(22));
    await expect(getRequestRepositories()).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });
    await expect(getRequestContext()).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });
  });

  it("changes nothing for an ordinary request", async () => {
    expect(await isDraftSite()).toBe(false);
    const ctx = await getRequestContext();
    expect(ctx.tenantId).not.toBe(DRAFT_TENANT_ID);
    const repos = await getRequestRepositories();
    expect(
      await repos.tenants.current({ tenantId: DRAFT_TENANT_ID, actor: ANONYMOUS_ACTOR }),
    ).toBeNull();
  });
});
