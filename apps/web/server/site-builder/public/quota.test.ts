import { describe, expect, it } from "vitest";
import { MemoryQuotaStore, type ReserveInput } from "./quota";

const T0 = new Date("2026-11-28T10:00:00Z");
const base = (over: Partial<ReserveInput> = {}): ReserveInput => ({
  day: "2026-11-28",
  ipHash: "a".repeat(32),
  ipLimit: 3,
  activeMs: 135_000,
  now: T0,
  budgetUsd: 20,
  reserveUsd: 0.3,
  ...over,
});
const later = (ms: number) => new Date(T0.getTime() + ms);

describe("MemoryQuotaStore", () => {
  it("allows 3 builds per visitor and day, one at a time", async () => {
    const q = new MemoryQuotaStore();
    const settle = (n = 0) =>
      q.settle({ day: "2026-11-28", ipHash: "a".repeat(32), reservedUsd: 0.3, actualUsd: n });
    expect(await q.reserve(base())).toBe("ok");
    expect(await q.reserve(base({ now: later(1000) }))).toBe("busy");
    await settle(0.1);
    expect(await q.reserve(base({ now: later(2000) }))).toBe("ok");
    await settle(0.1);
    expect(await q.reserve(base({ now: later(3000) }))).toBe("ok");
    await settle(0.1);
    expect(await q.reserve(base({ now: later(4000) }))).toBe("ip_limit");
    // Another visitor is not affected; the next day starts fresh.
    expect(await q.reserve(base({ ipHash: "b".repeat(32), now: later(4000) }))).toBe("ok");
    expect(await q.reserve(base({ day: "2026-11-29", now: later(86_400_000) }))).toBe("ok");
  });

  it("frees a crashed run's slot when its wall-time window passes", async () => {
    const q = new MemoryQuotaStore();
    expect(await q.reserve(base())).toBe("ok");
    expect(await q.reserve(base({ now: later(134_000) }))).toBe("busy");
    expect(await q.reserve(base({ now: later(135_001) }))).toBe("ok");
  });

  it("holds the global USD budget with reservations and settles to the real cost", async () => {
    const q = new MemoryQuotaStore();
    const opts = { budgetUsd: 1, reserveUsd: 0.3, ipLimit: 100 };
    const ids = ["1", "2", "3", "4"].map((c) => c.repeat(32));
    const results: string[] = [];
    for (const ipHash of ids) results.push(await q.reserve(base({ ...opts, ipHash })));
    // 3 x 0.3 = 0.9 fits, the 4th (1.2) does not.
    expect(results).toEqual(["ok", "ok", "ok", "budget"]);
    expect(q.global("2026-11-28").spentUsd).toBeCloseTo(0.9, 4);
    // A cheap run gives its unused reservation back.
    await q.settle({ day: "2026-11-28", ipHash: ids[0]!, reservedUsd: 0.3, actualUsd: 0.05 });
    expect(q.global("2026-11-28").spentUsd).toBeCloseTo(0.65, 4);
    expect(await q.reserve(base({ ...opts, ipHash: "5".repeat(32) }))).toBe("ok");
    expect(await q.reserve(base({ ...opts, ipHash: "6".repeat(32) }))).toBe("budget");
  });

  it("does not count a refused request against anything", async () => {
    const q = new MemoryQuotaStore();
    await q.reserve(base({ ipLimit: 1 }));
    await q.settle({ day: "2026-11-28", ipHash: "a".repeat(32), reservedUsd: 0.3, actualUsd: 0 });
    expect(await q.reserve(base({ ipLimit: 1 }))).toBe("ip_limit");
    expect(q.global("2026-11-28").builds).toBe(1);
  });

  it("records a key once and purges old days", async () => {
    const q = new MemoryQuotaStore();
    expect(await q.claimOnce("n1", "2026-11-26")).toBe(true);
    expect(await q.claimOnce("n1", "2026-11-26")).toBe(false);
    await q.reserve(base());
    expect(await q.purgeBefore("2026-11-27")).toBe(1);
    expect(await q.claimOnce("n1", "2026-11-26")).toBe(true);
  });
});
