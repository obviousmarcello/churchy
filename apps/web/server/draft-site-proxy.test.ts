// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { proxy } from "../proxy";
import { publicBuilderRuntime } from "@/server/site-builder-public";
import type { SiteDraft } from "@/server/site-builder/draft-schema";
import { hashDraftToken, newDraftToken } from "@/server/site-builder/public/token";
import { clearDraftSiteCache } from "./draft-site-load";
import { DRAFT_SITE_REQUESTS_PER_MINUTE } from "./draft-site-load";

/** The proxy's side of the generated demo website: rewrite, headers, cookies, 404s, limit. */

const NOW = Date.now();
function draft(denomination: "rk" | "ref"): SiteDraft {
  return {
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
      name: { value: "Mintavárosi Egyházközség", confidence: 1, sourceUrl: "https://x.example/" },
      shortName: { value: "Mintaváros", confidence: 1 },
      tagline: null,
      denomination: { value: denomination, confidence: 1 },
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

async function token(denomination: "rk" | "ref" = "rk") {
  const t = newDraftToken();
  await publicBuilderRuntime()!.store.create(draft(denomination), {
    tokenHash: hashDraftToken(t),
    ipHash: "a".repeat(32),
  });
  return t;
}

let ip = 0;
const get = (path: string, init: { headers?: Record<string, string> } = {}) =>
  new NextRequest(`http://localhost:3000${path}`, {
    headers: { "x-forwarded-for": `198.51.100.${(ip = (ip % 250) + 1)}`, ...init.headers },
  });

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "1");
  clearDraftSiteCache();
});
afterEach(() => vi.unstubAllEnvs());

describe("proxy: generated demo website", () => {
  it("rewrites the site's paths to the public routes and never sets a cookie", async () => {
    const t = await token();
    const home = await proxy(get(`/piszkozat/${t}/weboldal`));
    expect(home.headers.get("x-middleware-rewrite")).toMatch(/\/site-home$/);
    for (const path of ["", "/hirek", "/kapcsolat", "/rolunk"]) {
      const res = await proxy(get(`/piszkozat/${t}/weboldal${path}`));
      expect(res.headers.get("set-cookie"), path).toBeNull();
      expect(res.cookies.getAll(), path).toEqual([]);
    }
    // No demo session cookie even in demo mode, and none was on the request either.
    const withDemoCookie = await proxy(
      get(`/piszkozat/${t}/weboldal/hirek`, { headers: { cookie: "churchy_demo_session=x" } }),
    );
    expect(withDemoCookie.cookies.getAll()).toEqual([]);
  });

  it("marks the request with the base path and the token, only through the proxy", async () => {
    const t = await token();
    const res = await proxy(
      get(`/piszkozat/${t}/weboldal/hirek`, {
        // Forged marks from the client are dropped and replaced.
        headers: { "x-churchy-site-base": "/demo/x", "x-churchy-site-draft": "forged" },
      }),
    );
    const forwarded = res.headers.get("x-middleware-request-x-churchy-site-draft");
    expect(forwarded).toBe(t);
    expect(res.headers.get("x-middleware-request-x-churchy-site-base")).toBe(
      `/piszkozat/${t}/weboldal`,
    );
  });

  it("rewrites the church's own term slug (the draft's denomination decides)", async () => {
    const rk = await token("rk");
    const ref = await token("ref");
    const miserend = await proxy(get(`/piszkozat/${rk}/weboldal/miserend`));
    expect(miserend.headers.get("x-middleware-rewrite")).toMatch(/\/term\/service-schedule$/);
    // A Reformed church has no *miserend*: the path is just an unknown page there.
    const notTerm = await proxy(get(`/piszkozat/${ref}/weboldal/miserend`));
    expect(notTerm.headers.get("x-middleware-rewrite")).toMatch(/\/miserend$/);
    const rendi = await proxy(get(`/piszkozat/${ref}/weboldal/istentiszteleti-rend`));
    expect(rendi.headers.get("x-middleware-rewrite")).toMatch(/\/term\/service-schedule$/);
  });

  it("answers the plain 404 route for an unknown token, a bad token or a platform path", async () => {
    const t = await token();
    for (const path of [
      `/piszkozat/${"A".repeat(22)}/weboldal`,
      `/piszkozat/${t}/weboldal/admin`,
      `/piszkozat/${t}/weboldal/belepes`,
      `/piszkozat/${t}/weboldal/piszkozat/x`,
    ]) {
      const res = await proxy(get(path));
      expect(res.headers.get("x-middleware-rewrite"), path).toMatch(/\/piszkozat\/x$/);
      expect(res.headers.get("set-cookie"), path).toBeNull();
    }
    // A malformed token is not a draft path at all: the preview route 404s it itself.
    const res = await proxy(get(`/piszkozat/nincs-ilyen/weboldal`));
    expect(res.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("limits requests per visitor and refuses with 429, still without a cookie", async () => {
    const t = await token();
    const visitor = { headers: { "x-forwarded-for": "192.0.2.99" } };
    for (let i = 0; i < DRAFT_SITE_REQUESTS_PER_MINUTE; i++) {
      const ok = await proxy(get(`/piszkozat/${t}/weboldal`, visitor));
      expect(ok.status).toBe(200);
    }
    const refused = await proxy(get(`/piszkozat/${t}/weboldal`, visitor));
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("60");
    expect(refused.headers.get("set-cookie")).toBeNull();
  });
});
