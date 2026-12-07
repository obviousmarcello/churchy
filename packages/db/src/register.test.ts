import { describe, expect, it } from "vitest";
import { PLATFORM_DB_MODULES, DB_MODULES } from "./adapter";
import { registerDbAdapter } from "./register";

const never = (): never => {
  throw new Error("no connection expected");
};

describe("registerDbAdapter (platform database guard)", () => {
  it("tenants, billing and members are DB modules that need the platform database", () => {
    expect([...PLATFORM_DB_MODULES].sort()).toEqual([
      "absences",
      "billing",
      "members",
      "notifications",
      "organizations",
      "tenants",
    ]);
    for (const module of PLATFORM_DB_MODULES) expect(DB_MODULES).toContain(module);
  });

  it.each(["tenants", "billing", "members"])(
    "DATA_ADAPTER_%s=db without DATABASE_URL_PLATFORM stops at start-up",
    (module) => {
      const env = { [`DATA_ADAPTER_${module.toUpperCase()}`]: "db" };
      expect(() => registerDbAdapter(never, never, env)).toThrow(/DATABASE_URL_PLATFORM/);
    },
  );
});

describe("registerDbAdapter (D-30 master key guard)", () => {
  const platform = { DATABASE_URL_PLATFORM: "postgres://unused" };

  it.each(["contact", "requests", "hr"])(
    "DATA_ADAPTER_%s=db without CHURCHY_MASTER_KEY stops at start-up",
    (module) => {
      const env = { ...platform, [`DATA_ADAPTER_${module.toUpperCase()}`]: "db" };
      expect(() => registerDbAdapter(never, never, env)).toThrow(/CHURCHY_MASTER_KEY/);
    },
  );

  it("a malformed master key stops at start-up too, without echoing it", () => {
    const secret = "bm90LTMyLWJ5dGVz";
    const env = { DATA_ADAPTER_REQUESTS: "db", ...platform, CHURCHY_MASTER_KEY: secret };
    expect(() => registerDbAdapter(never, never, env)).toThrow(/exactly 32 bytes/);
    expect(() => registerDbAdapter(never, never, env)).not.toThrow(new RegExp(secret));
  });

  it("modules that do not store ciphertext are unaffected by a missing key", () => {
    expect(() => registerDbAdapter(never, never, { DATA_ADAPTER_NEWS: "db" })).not.toThrow();
  });
});
