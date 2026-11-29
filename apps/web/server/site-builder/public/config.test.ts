import { describe, expect, it } from "vitest";
import { publicConfigFromEnv, publicSecret } from "./config";

describe("publicConfigFromEnv", () => {
  it("has the safe defaults and the kill switch is off", () => {
    expect(publicConfigFromEnv({})).toEqual({
      enabled: false,
      perIpPerDay: 3,
      dailyBudgetUsd: 20,
      maxPages: 40,
      maxImages: 20,
      maxCostUsd: 0.3,
      maxInputTokens: 60_000,
      maxWallMs: 180_000,
      powBits: 16,
      powTtlMs: 300_000,
    });
  });

  it("is on only for exactly 1", () => {
    for (const v of ["true", "yes", "0", "", " 2 "]) {
      expect(publicConfigFromEnv({ SITE_BUILDER_PUBLIC_ENABLED: v }).enabled, v).toBe(false);
    }
    expect(publicConfigFromEnv({ SITE_BUILDER_PUBLIC_ENABLED: "1" }).enabled).toBe(true);
  });

  it("reads overrides, ignores garbage and clamps", () => {
    const c = publicConfigFromEnv({
      SITE_BUILDER_PUBLIC_IP_DAILY_LIMIT: "5",
      SITE_BUILDER_PUBLIC_DAILY_BUDGET_USD: "7.5",
      SITE_BUILDER_PUBLIC_MAX_PAGES: "999",
      SITE_BUILDER_PUBLIC_MAX_COST_USD: "abc",
      SITE_BUILDER_PUBLIC_MAX_SECONDS: "5",
    });
    expect(c.perIpPerDay).toBe(5);
    expect(c.dailyBudgetUsd).toBe(7.5);
    expect(c.maxPages).toBe(60);
    expect(c.maxCostUsd).toBe(0.3);
    expect(c.maxWallMs).toBe(180_000);
  });

  it("needs a secret of at least 32 characters", () => {
    expect(publicSecret({})).toBeNull();
    expect(publicSecret({ SITE_BUILDER_PUBLIC_SECRET: "short" })).toBeNull();
    expect(publicSecret({ SITE_BUILDER_PUBLIC_SECRET: "x".repeat(32) })).toBe("x".repeat(32));
  });
});
