import { describe, expect, it } from "vitest";
import { hashDraftToken, hashIp, isDraftToken, newDraftToken, utcDay } from "./token";

describe("draft token", () => {
  it("is 128 random bits as 22 base64url characters, never repeating", () => {
    const tokens = new Set(Array.from({ length: 2000 }, newDraftToken));
    expect(tokens.size).toBe(2000);
    for (const t of tokens) {
      expect(t).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(Buffer.from(t, "base64url")).toHaveLength(16);
      expect(isDraftToken(t)).toBe(true);
    }
  });

  it("rejects anything that is not a token", () => {
    for (const bad of ["", "abc", "a".repeat(21), "a".repeat(23), "a".repeat(21) + "!", null, 5]) {
      expect(isDraftToken(bad)).toBe(false);
    }
  });

  it("stores only a sha256 hash that does not contain the token", () => {
    const t = newDraftToken();
    const h = hashDraftToken(t);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain(t);
    expect(hashDraftToken(t)).toBe(h);
  });
});

describe("hashIp", () => {
  const secret = "s".repeat(40);
  it("is stable within a day, changes with the day and the secret, and hides the address", () => {
    const a = hashIp("203.0.113.9", secret, "2026-11-28");
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(hashIp("203.0.113.9", secret, "2026-11-28")).toBe(a);
    expect(hashIp("203.0.113.9", secret, "2026-11-29")).not.toBe(a);
    expect(hashIp("203.0.113.9", "t".repeat(40), "2026-11-28")).not.toBe(a);
    expect(hashIp("203.0.113.10", secret, "2026-11-28")).not.toBe(a);
    expect(a).not.toContain("203");
  });
  it("utcDay is the UTC date", () => {
    expect(utcDay(new Date("2026-11-28T23:59:59Z"))).toBe("2026-11-28");
    expect(utcDay(new Date("2026-11-29T00:00:00Z"))).toBe("2026-11-29");
  });
});
