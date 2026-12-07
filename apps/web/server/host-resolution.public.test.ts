import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EntitlementSources, Plan } from "@churchy/contracts";
// eslint-disable-next-line no-restricted-imports -- seed-data check (plan catalog), not application code
import { defaultDemoDataset } from "@churchy/data-mock";
import { clearPublicHostCache, publicHostDecision } from "./host-resolution.public";

/*
 * Host → answer for the proxy in production (SDD §4.1): only the public host of a church whose
 * plan has no public site is redirected; the platform database is mocked.
 */

vi.mock("server-only", () => ({}));

type Resolution =
  | { kind: "public"; tenantId: string; slug: string; suspended: boolean }
  | { kind: "app"; tenantId: string; slug: string; suspended: boolean }
  | { kind: "unknown" };

const state = vi.hoisted(() => ({
  hosts: new Map<string, unknown>(),
  sources: new Map<string, unknown>(),
  urls: new Map<string, string | null>(),
  domains: new Map<string, string[]>(),
  queries: 0,
}));

vi.mock("@/server/platform-db", () => ({
  resolveHost: async (host: string) => state.hosts.get(host) ?? { kind: "unknown" },
  getEntitlementsRow: async (tenantId: string) => state.sources.get(tenantId) ?? null,
  getPlatformDb: async () => ({
    query: async (text: string, values: string[]) => {
      if (text.includes("from domains")) {
        return { rows: (state.domains.get(values[0]!) ?? []).map((hostname) => ({ hostname })) };
      }
      state.queries += 1;
      return { rows: [{ url: state.urls.get(values[0]!) ?? null }] };
    },
  }),
}));

const plans = defaultDemoDataset().plans;
const planOf = (key: string): Plan => plans.find((p) => p.key === key)!;
const sourcesOf = (key: string): EntitlementSources => ({
  websitePlan: planOf(key),
  workspacePlan: null,
  deal: null,
});
const publicHost = (tenantId: string): Resolution => ({
  kind: "public",
  tenantId,
  slug: tenantId,
  suspended: false,
});

beforeEach(() => {
  clearPublicHostCache();
  state.hosts.clear();
  state.sources.clear();
  state.urls.clear();
  state.domains.clear();
  state.queries = 0;
  state.hosts.set("full.pelda.example", publicHost("t-full"));
  state.sources.set("t-full", sourcesOf("teljes"));
  state.hosts.set("own.pelda.example", publicHost("t-own"));
  state.sources.set("t-own", sourcesOf("munkater"));
  state.urls.set("t-own", "https://example.org");
  state.hosts.set("none.pelda.example", publicHost("t-none"));
  state.sources.set("t-none", sourcesOf("munkater"));
  state.hosts.set("app.example", {
    kind: "app",
    tenantId: "t-own",
    slug: "own",
    suspended: false,
  });
});

describe("publicHostDecision()", () => {
  it("serves a church with a public site", async () => {
    expect(await publicHostDecision("full.pelda.example")).toEqual({ kind: "serve" });
    // No address lookup for a plan that has a site.
    expect(state.queries).toBe(0);
  });

  it("redirects the public host of a Munkatér-only church to its own site with a 302", async () => {
    expect(await publicHostDecision("own.pelda.example")).toEqual({
      kind: "redirect",
      location: "https://example.org",
      status: 302,
    });
  });

  it("answers 404 when the stored address is one of the church's own domains", async () => {
    state.urls.set("t-own", "https://plebania.example.hu/");
    state.domains.set("t-own", ["plebania.example.hu"]);
    expect(await publicHostDecision("own.pelda.example")).toEqual({ kind: "notFound" });
  });

  it("answers 404 without an address", async () => {
    expect(await publicHostDecision("none.pelda.example")).toEqual({ kind: "notFound" });
  });

  it("never touches the app host (the church signs in there), unknown hosts or a missing host", async () => {
    expect(await publicHostDecision("app.example")).toEqual({ kind: "serve" });
    expect(await publicHostDecision("who.example")).toEqual({ kind: "serve" });
    expect(await publicHostDecision(null)).toEqual({ kind: "serve" });
  });

  it("caches the answer per church for a while", async () => {
    await publicHostDecision("own.pelda.example");
    await publicHostDecision("own.pelda.example");
    expect(state.queries).toBe(1);
  });
});
