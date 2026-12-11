import { expect, it } from "vitest";
import { systemCtx } from "../../ctx";
import { defineContractSuite, expectContractError } from "../harness";

export const jobMarkersContract = defineContractSuite("jobMarkers", (t) => {
  it("claims a key once per tenant", async () => {
    const a = systemCtx(t.env.tenantA);
    expect(await t.repo.claim(a, "test-queue:one:3d")).toBe(true);
    expect(await t.repo.claim(a, "test-queue:one:3d")).toBe(false);
    expect(await t.repo.claim(a, "test-queue:one:1d")).toBe(true);
    // The same key in another tenant is a different marker.
    expect(await t.repo.claim(systemCtx(t.env.tenantB), "test-queue:one:3d")).toBe(true);
  });

  it("claims atomically under concurrency", async () => {
    const a = systemCtx(t.env.tenantA);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => t.repo.claim(a, "test-queue:race:x")),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("rejects empty keys and non-tenant or anonymous contexts", async () => {
    await expectContractError(t.repo.claim(t.ctx.a, " "), "VALIDATION");
    await expectContractError(t.repo.claim(t.ctx.org, "q:x:y"), "CONTEXT");
    await expectContractError(t.repo.claim(t.ctx.platform, "q:x:y"), "CONTEXT");
    await expectContractError(t.repo.claim(t.ctx.anonA, "q:x:y"), "FORBIDDEN");
  });
});
