/**
 * Limits and switches of the public site builder (the landing page's paste-URL box). Everything is
 * env-configurable; the defaults are deliberately tight. Read per call so tests can pass an env.
 */

export type Env = Record<string, string | undefined>;

export interface PublicBuildConfig {
  /** `SITE_BUILDER_PUBLIC_ENABLED=1` (kill switch; off unless exactly "1"). */
  readonly enabled: boolean;
  /** Builds per visitor (hashed IP) and UTC day. */
  readonly perIpPerDay: number;
  /** USD the public builder may spend per UTC day, all visitors together. */
  readonly dailyBudgetUsd: number;
  readonly maxPages: number;
  /** Images listed in the draft (never downloaded for an anonymous run). */
  readonly maxImages: number;
  readonly maxCostUsd: number;
  readonly maxInputTokens: number;
  readonly maxWallMs: number;
  /** Leading zero bits of the proof-of-work. */
  readonly powBits: number;
  readonly powTtlMs: number;
}

const num = (v: string | undefined, fallback: number, min: number, max: number): number => {
  const n = Number(v);
  return v !== undefined && v.trim() !== "" && Number.isFinite(n) && n >= min
    ? Math.min(n, max)
    : fallback;
};

export function publicConfigFromEnv(env: Env = process.env): PublicBuildConfig {
  return {
    enabled: env.SITE_BUILDER_PUBLIC_ENABLED?.trim() === "1",
    perIpPerDay: Math.floor(num(env.SITE_BUILDER_PUBLIC_IP_DAILY_LIMIT, 3, 1, 100)),
    dailyBudgetUsd: num(env.SITE_BUILDER_PUBLIC_DAILY_BUDGET_USD, 20, 0.5, 10_000),
    maxPages: Math.floor(num(env.SITE_BUILDER_PUBLIC_MAX_PAGES, 40, 1, 60)),
    maxImages: Math.floor(num(env.SITE_BUILDER_PUBLIC_MAX_IMAGES, 20, 0, 60)),
    maxCostUsd: num(env.SITE_BUILDER_PUBLIC_MAX_COST_USD, 0.3, 0.01, 1),
    maxInputTokens: Math.floor(
      num(env.SITE_BUILDER_PUBLIC_MAX_INPUT_TOKENS, 60_000, 5_000, 120_000),
    ),
    maxWallMs: Math.floor(num(env.SITE_BUILDER_PUBLIC_MAX_SECONDS, 180, 10, 280)) * 1000,
    powBits: Math.floor(num(env.SITE_BUILDER_PUBLIC_POW_BITS, 16, 8, 24)),
    powTtlMs: 5 * 60_000,
  };
}

/** Server secret for the proof-of-work signatures and the daily IP salt (`SITE_BUILDER_PUBLIC_SECRET`, >= 32 chars). */
export const PUBLIC_SECRET_ENV = "SITE_BUILDER_PUBLIC_SECRET";
export const MIN_SECRET_LENGTH = 32;

export function publicSecret(env: Env = process.env): string | null {
  const s = env[PUBLIC_SECRET_ENV]?.trim();
  return s && s.length >= MIN_SECRET_LENGTH ? s : null;
}
