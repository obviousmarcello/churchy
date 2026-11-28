import { describe, expect, it } from "vitest";
import { draftClaimer, NoopDraftClaimer, type DraftClaimer } from "./claim";

describe("DraftClaimer", () => {
  it("is a no-op until the Auth slice exists: nothing is claimed, nothing throws", async () => {
    const claimer: DraftClaimer = new NoopDraftClaimer();
    await expect(claimer.claim({ token: "a".repeat(22), tenantId: "t" })).resolves.toEqual({
      claimed: false,
      reason: "not_implemented",
    });
    expect(draftClaimer).toBeInstanceOf(NoopDraftClaimer);
  });
});
