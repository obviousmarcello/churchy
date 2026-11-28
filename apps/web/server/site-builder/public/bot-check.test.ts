// @vitest-environment node
import { describe, expect, it } from "vitest";
import { solvePow, type PowChallenge } from "@/lib/site-builder/pow";
import { PowBotCheck } from "./bot-check";
import { MemoryQuotaStore } from "./quota";

const secret = "k".repeat(40);
const NOW = new Date("2026-11-28T10:00:00Z");

function setup(bits = 8) {
  const quota = new MemoryQuotaStore();
  const check = new PowBotCheck({
    secret,
    bits,
    ttlMs: 300_000,
    claimOnce: (nonce, now) => quota.claimOnce(nonce, now.toISOString().slice(0, 10)),
  });
  return check;
}
const solve = async (c: PowChallenge) => ({ ...c, counter: await solvePow(c) });

describe("PowBotCheck", () => {
  it("accepts a solved fresh challenge once (replay refused)", async () => {
    const check = setup();
    const proof = { website: "", pow: await solve(check.issue(NOW)) };
    expect(await check.verify(proof, NOW)).toBe(true);
    expect(await check.verify(proof, NOW)).toBe(false);
  });

  it("refuses a counter that does not solve the challenge", async () => {
    const check = setup(12);
    const c = check.issue(NOW);
    const good = await solvePow(c);
    // Counter 0 is below the first solution unless the first solution is 0 itself.
    if (good > 0) expect(await check.verify({ pow: { ...c, counter: 0 } }, NOW)).toBe(false);
    expect(await check.verify({ pow: { ...c, counter: good } }, NOW)).toBe(true);
  });

  it("refuses an expired challenge", async () => {
    const check = setup();
    const c = check.issue(NOW);
    const proof = { pow: { ...c, counter: await solvePow(c) } };
    expect(await check.verify(proof, new Date(NOW.getTime() + 300_001))).toBe(false);
  });

  it("refuses a forged signature, lowered difficulty and a far-future expiry", async () => {
    const check = setup(10);
    const c = check.issue(NOW);
    const counter = await solvePow(c);
    expect(await check.verify({ pow: { ...c, sig: "A".repeat(c.sig.length), counter } }, NOW)).toBe(
      false,
    );
    const easy = setup(4).issue(NOW);
    expect(await check.verify({ pow: { ...easy, counter: await solvePow(easy) } }, NOW)).toBe(
      false,
    );
    const long = { ...c, exp: c.exp + 86_400_000 };
    expect(await check.verify({ pow: { ...long, counter } }, NOW)).toBe(false);
    // A challenge signed by another server secret is refused.
    const other = new PowBotCheck({
      secret: "z".repeat(40),
      bits: 8,
      ttlMs: 300_000,
      claimOnce: async () => true,
    });
    const foreign = other.issue(NOW);
    expect(await check.verify({ pow: { ...foreign, counter: await solvePow(foreign) } }, NOW)).toBe(
      false,
    );
  });

  it("refuses a filled honeypot and malformed proofs", async () => {
    const check = setup();
    const c = check.issue(NOW);
    const pow = { ...c, counter: await solvePow(c) };
    expect(await check.verify({ website: "http://spam.example", pow }, NOW)).toBe(false);
    for (const bad of [null, undefined, "x", {}, { pow: {} }, { pow: { ...pow, counter: -1 } }]) {
      expect(await check.verify(bad, NOW)).toBe(false);
    }
  });
});
