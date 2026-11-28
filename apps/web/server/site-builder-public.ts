import "server-only";

import { randomBytes } from "node:crypto";
import { demoModeEnabled } from "@/lib/demo/flag";
import {
  DbPublicDraftStore,
  DbQuotaStore,
  platformDbEnabled,
  writePublicBuildAudit,
} from "@/server/platform-db";
import { ANTHROPIC_KEY_ENV } from "@/server/site-builder-mode";
import { FIXTURE_ORIGIN, fixturePlan, fixtureTransport } from "@/server/site-builder/fixtures";
import { AnthropicPlanner, FakePlanner } from "@/server/site-builder/llm";
import { PowBotCheck, type BotCheck } from "@/server/site-builder/public/bot-check";
import {
  publicConfigFromEnv,
  publicSecret,
  type PublicBuildConfig,
} from "@/server/site-builder/public/config";
import { MemoryQuotaStore, type QuotaStore } from "@/server/site-builder/public/quota";
import type { PublicRunDeps } from "@/server/site-builder/public/run";
import { MemoryPublicDraftStore, type PublicDraftStore } from "@/server/site-builder/public/store";
import { SiteFetcher } from "@/server/site-builder/site-fetcher";
import { utcDay } from "@/server/site-builder/public/token";

/**
 * Wires the public site builder (landing page) to its environment.
 *
 * - `demo`: DEMO_MODE. The fixture church from memory, the fake planner, in-memory counters and
 *   drafts: no network, no key, no database. The kill switch does not apply.
 * - `live`: `SITE_BUILDER_PUBLIC_ENABLED=1` and the platform database, `ANTHROPIC_API_KEY` and
 *   `SITE_BUILDER_PUBLIC_SECRET` are all present. Demo mode refuses to start with those credentials
 *   (`lib/demo/safety.ts`), so this runs on a non-demo deployment (APP_ENV=staging/production).
 * - `off`: anything else (the default). The landing page then shows no live box.
 */
export type PublicBuilderMode = "demo" | "live" | "off";

export function publicBuilderMode(
  env: Record<string, string | undefined> = process.env,
): PublicBuilderMode {
  if (demoModeEnabled(env)) return "demo";
  const config = publicConfigFromEnv(env);
  return config.enabled &&
    platformDbEnabled(env) &&
    Boolean(env[ANTHROPIC_KEY_ENV]?.trim()) &&
    publicSecret(env) !== null
    ? "live"
    : "off";
}

type Shared = {
  __publicBuilderQuota?: MemoryQuotaStore;
  __publicBuilderStore?: MemoryPublicDraftStore;
  __publicBuilderSecret?: string;
};
const shared = () => globalThis as Shared;

export interface PublicBuilderRuntime {
  readonly mode: "demo" | "live";
  readonly config: PublicBuildConfig;
  readonly quota: QuotaStore;
  readonly store: PublicDraftStore;
  readonly botCheck: BotCheck;
  readonly runDeps: Omit<PublicRunDeps, "signal">;
}

/** The runtime for this request, or null when the public builder is off. */
export function publicBuilderRuntime(
  env: Record<string, string | undefined> = process.env,
): PublicBuilderRuntime | null {
  const mode = publicBuilderMode(env);
  if (mode === "off") return null;
  const config = publicConfigFromEnv(env);
  const demo = mode === "demo";
  const g = shared();
  const secret = demo
    ? (g.__publicBuilderSecret ??= randomBytes(32).toString("hex"))
    : (publicSecret(env) as string);
  const quota: QuotaStore = demo
    ? (g.__publicBuilderQuota ??= new MemoryQuotaStore())
    : new DbQuotaStore();
  const store: PublicDraftStore = demo
    ? (g.__publicBuilderStore ??= new MemoryPublicDraftStore())
    : new DbPublicDraftStore();
  const botCheck = new PowBotCheck({
    secret,
    bits: config.powBits,
    ttlMs: config.powTtlMs,
    claimOnce: (nonce, now) => quota.claimOnce(nonce, utcDay(now)),
  });
  const limits = {
    maxPages: config.maxPages,
    maxImages: config.maxImages,
    maxTotalBytes: 16 * 1024 * 1024,
  };
  const runDeps: PublicRunDeps = {
    config,
    secret,
    quota,
    botCheck,
    store,
    audit: async (entry) => {
      if (!demo) await writePublicBuildAudit(entry);
    },
    startUrlFor: demo ? () => `${FIXTURE_ORIGIN}/` : undefined,
    buildDepsFor: (startUrl, signal) => {
      if (demo) {
        return {
          planner: new FakePlanner(fixturePlan),
          signal,
          fetcher: new SiteFetcher(startUrl, {
            limits: { ...limits, minDelayMs: 0 },
            sleep: async () => {},
            transport: fixtureTransport(),
          }),
        };
      }
      const key = env[ANTHROPIC_KEY_ENV]?.trim();
      if (!key) return null;
      return {
        planner: new AnthropicPlanner(key),
        signal,
        fetcher: new SiteFetcher(startUrl, { limits }),
      };
    },
  };
  return { mode, config, quota, store, botCheck, runDeps };
}
