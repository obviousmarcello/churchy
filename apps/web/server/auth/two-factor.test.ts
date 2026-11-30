import { beforeEach, describe, expect, it } from "vitest";
import type { AuthDeps } from "./service";
import type { AuthSession, SupabaseAuthApi } from "./supabase";
import {
  confirmEnrollment,
  redeemRecoveryCode,
  verifySecondFactor,
  type TwoFactorStore,
} from "./two-factor";

const U = "44444444-4444-4444-8444-444444444444";
const tokens = { accessToken: "at.aal1.sig", refreshToken: "rt-aal1-xx", expiresAt: 2_000_000_000 };
const aal2: AuthSession = {
  ...tokens,
  accessToken: "at.aal2.sig",
  userId: U,
  email: "e@pelda.hu",
  level: "aal2",
};

function memoryStore() {
  const codes: { id: string; hash: string; used: boolean }[] = [];
  let enabled = false;
  let next = 0;
  const store: TwoFactorStore = {
    async replaceRecoveryCodes(_u, hashes) {
      codes.length = 0;
      for (const hash of hashes) codes.push({ id: `c${next++}`, hash, used: false });
    },
    async unusedRecoveryCodes() {
      return codes.filter((c) => !c.used).map(({ id, hash }) => ({ id, hash }));
    },
    async useRecoveryCode(_u, id) {
      const c = codes.find((x) => x.id === id && !x.used);
      if (!c) return false;
      c.used = true;
      return true;
    },
    async deleteRecoveryCodes() {
      codes.length = 0;
    },
    async setTwoFactorEnabled(_u, value) {
      enabled = value;
    },
  };
  return { store, codes, enabled: () => enabled };
}

describe("two-factor sign-in", () => {
  let factors: string[];
  let deps: AuthDeps;
  let attempts: number;

  beforeEach(() => {
    factors = ["f-1"];
    attempts = 0;
    const api: Partial<SupabaseAuthApi> = {
      async verifyTotp(_t, factorId, code) {
        return factors.includes(factorId) && code === "123456" ? aal2 : null;
      },
      async removeTotpFactors() {
        factors = [];
        return true;
      },
    };
    deps = {
      api: api as SupabaseAuthApi,
      hashSecret: "s",
      takeAttempt: async (_k, limit) => ++attempts <= limit * 2, // pair + account key per call
    };
  });

  const input = { tokens, userId: U, email: "e@pelda.hu", factorId: "f-1", ip: "1.2.3.4" };

  it("confirms enrolment with a correct code: aal2 session, mirror on, 10 recovery codes stored hashed", async () => {
    const mem = memoryStore();
    const res = await confirmEnrollment(deps, mem.store, { ...input, code: "123 456" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.session.level).toBe("aal2");
    expect(res.recoveryCodes).toHaveLength(10);
    expect(mem.enabled()).toBe(true);
    expect(mem.codes).toHaveLength(10);
    for (const [i, code] of res.recoveryCodes.entries()) {
      expect(mem.codes[i]!.hash).not.toContain(code.replaceAll("-", ""));
    }
  });

  it("refuses a wrong or malformed code and stores nothing", async () => {
    const mem = memoryStore();
    for (const code of ["000000", "12345", "abcdef"]) {
      expect(await confirmEnrollment(deps, mem.store, { ...input, code })).toEqual({
        ok: false,
        reason: "wrong_code",
      });
    }
    expect(mem.codes).toHaveLength(0);
    expect(mem.enabled()).toBe(false);
  });

  it("raises the session to aal2 at the 2FA prompt", async () => {
    expect(await verifySecondFactor(deps, { ...input, code: "123456" })).toEqual({
      ok: true,
      session: aal2,
    });
    expect(await verifySecondFactor(deps, { ...input, code: "654321" })).toEqual({
      ok: false,
      reason: "wrong_code",
    });
  });

  it("rate-limits the 2FA prompt (6th attempt refused)", async () => {
    const results = [];
    for (let i = 0; i < 6; i++)
      results.push(await verifySecondFactor(deps, { ...input, code: "000000" }));
    expect(results.at(-1)).toEqual({ ok: false, reason: "rate_limited" });
  });

  it("a recovery code works once and removes the lost authenticator", async () => {
    const mem = memoryStore();
    const enrolled = await confirmEnrollment(deps, mem.store, { ...input, code: "123456" });
    if (!enrolled.ok) throw new Error("enrolment failed");
    attempts = 0;
    const code = enrolled.recoveryCodes[3]!;
    const recover = { userId: U, email: "e@pelda.hu", ip: "1.2.3.4" };

    expect(
      await redeemRecoveryCode(deps, mem.store, { ...recover, code: "ABCD-EFGH-JKMN" }),
    ).toEqual({
      ok: false,
      reason: "wrong_code",
    });
    expect(factors).toEqual(["f-1"]);

    expect(await redeemRecoveryCode(deps, mem.store, { ...recover, code })).toEqual({ ok: true });
    expect(factors).toEqual([]);
    expect(mem.enabled()).toBe(false);
    // Spent, and the rest went with the old authenticator.
    expect(await redeemRecoveryCode(deps, mem.store, { ...recover, code })).toEqual({
      ok: false,
      reason: "wrong_code",
    });
  });
});
