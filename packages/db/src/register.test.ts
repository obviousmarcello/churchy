import { describe, expect, it } from "vitest";
import { PLATFORM_DB_MODULES, DB_MODULES } from "./adapter";
import { registerDbAdapter } from "./register";

const never = (): never => {
  throw new Error("no connection expected");
};

describe("registerDbAdapter (platform database guard)", () => {
  it("tenants, billing and members are DB modules that need the platform database", () => {
    expect([...PLATFORM_DB_MODULES].sort()).toEqual([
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
