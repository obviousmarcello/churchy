/**
 * Abuse and cost counters of the public builder. The store contract is atomic: the DB implementation
 * (`platform-db/quota.ts`, table `site_build_quota`) holds across serverless instances; the memory
 * implementation (demo, tests) is per process. Budget math is in USD, rounded to 4 decimals.
 */

export type ReserveResult = "ok" | "ip_limit" | "busy" | "budget";

export interface ReserveInput {
  readonly day: string;
  readonly ipHash: string;
  readonly ipLimit: number;
  /** The wall-time slot of one running build per visitor. */
  readonly activeMs: number;
  readonly now: Date;
  readonly budgetUsd: number;
  /** The most one run may cost; held against the budget until `settle`. */
  readonly reserveUsd: number;
}

export interface SettleInput {
  readonly day: string;
  readonly ipHash: string;
  readonly reservedUsd: number;
  readonly actualUsd: number;
}

export interface QuotaStore {
  /** All three checks and increments together or none of them. */
  reserve(input: ReserveInput): Promise<ReserveResult>;
  /** Replaces the reservation with the real cost and frees the visitor's running slot. */
  settle(input: SettleInput): Promise<void>;
  /** Records a key once; false if it exists. */
  claimOnce(key: string, day: string): Promise<boolean>;
  /** Deletes counters of days before `day`. */
  purgeBefore(day: string): Promise<number>;
}

export const roundUsd = (n: number): number => Math.round(n * 10_000) / 10_000;

interface Row {
  builds: number;
  spent: number;
  activeUntil: number | null;
}

export class MemoryQuotaStore implements QuotaStore {
  private readonly rows = new Map<string, Row>();
  private key = (scope: string, day: string) => `${day}|${scope}`;

  async reserve(i: ReserveInput): Promise<ReserveResult> {
    const g = this.rows.get(this.key("global", i.day)) ?? {
      builds: 0,
      spent: 0,
      activeUntil: null,
    };
    if (roundUsd(g.spent + i.reserveUsd) > i.budgetUsd) return "budget";
    const ipKey = this.key(`ip:${i.ipHash}`, i.day);
    const ip = this.rows.get(ipKey) ?? { builds: 0, spent: 0, activeUntil: null };
    if (ip.builds >= i.ipLimit) return "ip_limit";
    if (ip.activeUntil !== null && ip.activeUntil > i.now.getTime()) return "busy";
    this.rows.set(this.key("global", i.day), {
      ...g,
      builds: g.builds + 1,
      spent: roundUsd(g.spent + i.reserveUsd),
    });
    this.rows.set(ipKey, {
      ...ip,
      builds: ip.builds + 1,
      activeUntil: i.now.getTime() + i.activeMs,
    });
    return "ok";
  }

  async settle(i: SettleInput): Promise<void> {
    const gKey = this.key("global", i.day);
    const g = this.rows.get(gKey);
    if (g)
      this.rows.set(gKey, {
        ...g,
        spent: Math.max(0, roundUsd(g.spent - i.reservedUsd + i.actualUsd)),
      });
    const ipKey = this.key(`ip:${i.ipHash}`, i.day);
    const ip = this.rows.get(ipKey);
    if (ip) this.rows.set(ipKey, { ...ip, activeUntil: null });
  }

  async claimOnce(key: string, day: string): Promise<boolean> {
    const k = this.key(`pow:${key}`, day);
    if (this.rows.has(k)) return false;
    this.rows.set(k, { builds: 1, spent: 0, activeUntil: null });
    return true;
  }

  async purgeBefore(day: string): Promise<number> {
    let n = 0;
    for (const k of [...this.rows.keys()]) {
      if (k.slice(0, 10) < day) {
        this.rows.delete(k);
        n++;
      }
    }
    return n;
  }

  /** Test helper: the day's global counters. */
  global(day: string): { builds: number; spentUsd: number } {
    const g = this.rows.get(this.key("global", day));
    return { builds: g?.builds ?? 0, spentUsd: g?.spent ?? 0 };
  }
}
