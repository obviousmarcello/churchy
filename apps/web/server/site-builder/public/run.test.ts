// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { solvePow } from "@/lib/site-builder/pow";
import { FIXTURE_ORIGIN, fixturePlan, fixtureTransport } from "../fixtures";
import { FakePlanner } from "../llm";
import { SiteFetcher } from "../site-fetcher";
import { PowBotCheck } from "./bot-check";
import { publicConfigFromEnv } from "./config";
import { MemoryQuotaStore } from "./quota";
import {
  PUBLIC_ATTESTATION_STATEMENT,
  runPublicBuild,
  type PublicAuditEntry,
  type PublicEvent,
  type PublicRunDeps,
} from "./run";
import { MemoryPublicDraftStore } from "./store";
import { hashDraftToken, hashIp, isDraftToken } from "./token";

vi.mock("server-only", () => ({}));

const secret = "r".repeat(40);
const NOW = new Date("2026-11-28T10:00:00Z");

function setup(env: Record<string, string> = {}) {
  const config = {
    ...publicConfigFromEnv({ SITE_BUILDER_PUBLIC_ENABLED: "1", ...env }),
    powBits: 8,
  };
  const quota = new MemoryQuotaStore();
  const store = new MemoryPublicDraftStore();
  const audits: PublicAuditEntry[] = [];
  const botCheck = new PowBotCheck({
    secret,
    bits: config.powBits,
    ttlMs: config.powTtlMs,
    claimOnce: (n, now) => quota.claimOnce(n, now.toISOString().slice(0, 10)),
  });
  const crawled: string[] = [];
  const limitsSeen: unknown[] = [];
  const deps: { -readonly [K in keyof PublicRunDeps]: PublicRunDeps[K] } = {
    config,
    secret,
    quota,
    botCheck,
    store,
    audit: async (e: PublicAuditEntry) => void audits.push(e),
    now: () => NOW,
    startUrlFor: () => `${FIXTURE_ORIGIN}/`,
    buildDepsFor: (startUrl: string, signal: AbortSignal) => {
      crawled.push(startUrl);
      const fetcher = new SiteFetcher(startUrl, {
        limits: { maxPages: config.maxPages, maxImages: config.maxImages, minDelayMs: 0 },
        sleep: async () => {},
        transport: fixtureTransport(),
      });
      limitsSeen.push(fetcher.limits);
      return { planner: new FakePlanner(fixturePlan), fetcher, signal };
    },
  };
  const body = async (over: Record<string, unknown> = {}) => {
    const c = botCheck.issue(NOW);
    return {
      url: "https://pelda-plebania.hu/?secret=1",
      attested: true,
      proof: { website: "", pow: { ...c, counter: await solvePow(c) } },
      ...over,
    };
  };
  const run = async (b: unknown, ip = "203.0.113.5") => {
    const events: PublicEvent[] = [];
    await runPublicBuild({ body: b, ip }, deps, (e) => events.push(e));
    return events;
  };
  return { deps, quota, store, audits, crawled, limitsSeen, body, run, config };
}
const last = (events: PublicEvent[]) => events[events.length - 1]!;

describe("runPublicBuild", () => {
  it("builds a draft from the (fixture) site and returns an unguessable token", async () => {
    const s = setup();
    const events = await s.run(await s.body());
    const end = last(events);
    expect(end.type).toBe("draft");
    if (end.type !== "draft") return;
    expect(isDraftToken(end.token)).toBe(true);
    expect(events.some((e) => e.type === "stage")).toBe(true);
    const draft = await s.store.getByTokenHash(hashDraftToken(end.token), NOW);
    expect(draft?.meta.operatorId).toBe("public");
    // Attestation recorded with time, hashed IP and host; no raw IP, no query string.
    expect(draft?.meta.consent.statement).toBe(PUBLIC_ATTESTATION_STATEMENT);
    expect(draft?.meta.public).toEqual({
      attestedAt: NOW.toISOString(),
      host: "pelda-plebania.hu",
      ipHash: hashIp("203.0.113.5", secret, "2026-11-28"),
    });
    const stored = JSON.stringify(draft);
    expect(stored).not.toContain("203.0.113.5");
    expect(stored).not.toContain("secret=1");
    // Audit: no personal data, no URL.
    expect(s.audits).toHaveLength(1);
    const audit = JSON.stringify(s.audits[0]);
    expect(audit).toContain("pelda-plebania.hu");
    expect(audit).not.toContain("203.0.113.5");
    expect(audit).not.toContain("secret");
    expect(s.audits[0]?.ipHash).toMatch(/^[0-9a-f]{32}$/);
    // The draft token itself is not stored anywhere.
    expect(stored).not.toContain(end.token);
  });

  it("applies the tight public caps to the fetcher and the run budget", async () => {
    const s = setup();
    await s.run(await s.body());
    expect(s.limitsSeen[0]).toMatchObject({ maxPages: 40, maxImages: 20 });
  });

  it("requires the attestation (nothing is crawled, no quota spent)", async () => {
    const s = setup();
    for (const attested of [false, undefined, "true", 1]) {
      const events = await s.run(await s.body({ attested }));
      expect(events).toEqual([{ type: "failed", code: "no_attestation" }]);
    }
    expect(s.crawled).toEqual([]);
    expect(s.quota.global("2026-11-28").builds).toBe(0);
  });

  it("refuses invalid URLs and malformed bodies with generic codes", async () => {
    const s = setup();
    for (const url of [
      "http://127.0.0.1/",
      "https://pelda.hu:8080/",
      "ftp://x.hu",
      "https://intranet/",
    ]) {
      expect(await s.run(await s.body({ url }))).toEqual([{ type: "failed", code: "invalid_url" }]);
    }
    expect(await s.run("nope")).toEqual([{ type: "failed", code: "invalid_request" }]);
    expect(s.crawled).toEqual([]);
  });

  it("requires a valid proof-of-work, used once, and the empty honeypot", async () => {
    const s = setup();
    const b = await s.body();
    expect(last(await s.run(b)).type).toBe("draft");
    expect(await s.run(b, "198.51.100.1")).toEqual([{ type: "failed", code: "bot_check" }]);
    expect(await s.run(await s.body({ proof: undefined }))).toEqual([
      { type: "failed", code: "bot_check" },
    ]);
    const c = s.deps.botCheck.issue(NOW);
    const proof = { website: "spam", pow: { ...c, counter: await solvePow(c) } };
    expect(await s.run(await s.body({ proof }))).toEqual([{ type: "failed", code: "bot_check" }]);
  });

  it("limits a visitor to 3 builds a day, then rate_limited", async () => {
    const s = setup();
    for (let i = 0; i < 3; i++) expect(last(await s.run(await s.body())).type).toBe("draft");
    expect(await s.run(await s.body())).toEqual([{ type: "failed", code: "rate_limited" }]);
    // Another visitor still works.
    expect(last(await s.run(await s.body(), "198.51.100.77")).type).toBe("draft");
  });

  it("allows one running build per visitor", async () => {
    const s = setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const inner = fixtureTransport();
    s.deps.buildDepsFor = (startUrl, signal) => ({
      planner: new FakePlanner(fixturePlan),
      signal,
      fetcher: new SiteFetcher(startUrl, {
        limits: { minDelayMs: 0 },
        sleep: async () => {},
        transport: async (input) => {
          await gate;
          return inner(input);
        },
      }),
    });
    const first = s.run(await s.body());
    await new Promise((r) => setTimeout(r, 20));
    expect(await s.run(await s.body())).toEqual([{ type: "failed", code: "busy" }]);
    release();
    expect(last(await first).type).toBe("draft");
  });

  it("stops at the global daily budget", async () => {
    const s = setup({ SITE_BUILDER_PUBLIC_DAILY_BUDGET_USD: "0.5" });
    expect(last(await s.run(await s.body(), "10.0.0.1")).type).toBe("draft");
    // The fixture run is nearly free, so exhaust the budget by reserving directly.
    await s.quota.reserve({
      day: "2026-11-28",
      ipHash: "z".repeat(32),
      ipLimit: 9,
      activeMs: 1,
      now: NOW,
      budgetUsd: 20,
      reserveUsd: 0.45,
    });
    expect(await s.run(await s.body(), "10.0.0.2")).toEqual([
      { type: "failed", code: "unavailable" },
    ]);
  });

  it("answers failures with a generic code only (no message, URL or stack)", async () => {
    const s = setup();
    s.deps.buildDepsFor = () => {
      throw new Error("boom https://secret.example/?q=1 203.0.113.5");
    };
    const events = await s.run(await s.body());
    expect(events).toEqual([{ type: "failed", code: "error" }]);
    expect(JSON.stringify(events)).not.toMatch(/boom|secret|203\./);
    // The reservation is settled: the visitor can try again.
    s.deps.buildDepsFor = () => null;
    expect(await s.run(await s.body())).toEqual([{ type: "failed", code: "unavailable" }]);
  });

  it("maps robots refusals and an unreachable site to their codes and charges nothing", async () => {
    const s = setup();
    s.deps.buildDepsFor = (startUrl, signal) => ({
      planner: new FakePlanner(fixturePlan),
      signal,
      fetcher: new SiteFetcher(startUrl, {
        limits: { minDelayMs: 0 },
        sleep: async () => {},
        transport: async (url) => ({ ok: false, code: "network", url }),
      }),
    });
    const events = await s.run(await s.body());
    expect(last(events).type).toBe("failed");
    expect(["unreachable", "robots_blocked"]).toContain((last(events) as { code: string }).code);
    expect(s.quota.global("2026-11-28").spentUsd).toBe(0);
  });
});
