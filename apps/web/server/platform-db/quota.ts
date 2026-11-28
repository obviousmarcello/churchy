import "server-only";

import { getPlatformDb, type PlatformDb } from "./client";
import {
  roundUsd,
  type QuotaStore,
  type ReserveInput,
  type ReserveResult,
  type SettleInput,
} from "../site-builder/public/quota";

/**
 * The public site builder's counters in `site_build_quota` (0029_site_build_public), through the
 * platform role. Every check is a guarded upsert (`... ON CONFLICT DO UPDATE ... WHERE <cap>`), so
 * the caps hold across serverless instances without a lock; `reserve` runs both upserts in one
 * transaction and rolls back when the second refuses.
 */
class Refused extends Error {
  constructor(readonly result: ReserveResult) {
    super(result);
  }
}

export class DbQuotaStore implements QuotaStore {
  constructor(private readonly dbOverride?: Pick<PlatformDb, "query" | "transaction">) {}

  private db():
    Promise<Pick<PlatformDb, "query" | "transaction">> | Pick<PlatformDb, "query" | "transaction"> {
    return this.dbOverride ?? getPlatformDb();
  }

  async reserve(i: ReserveInput): Promise<ReserveResult> {
    if (i.reserveUsd > i.budgetUsd) return "budget";
    const db = await this.db();
    try {
      await db.transaction(async (tx) => {
        const global = await tx.query(
          `insert into site_build_quota as q (scope, day, builds, spent_usd)
           values ('global', $1, 1, $2::numeric)
           on conflict (scope, day) do update
             set builds = q.builds + 1, spent_usd = q.spent_usd + $2::numeric, updated_at = now()
             where q.spent_usd + $2::numeric <= $3::numeric
           returning 1`,
          [i.day, i.reserveUsd, i.budgetUsd],
        );
        if (global.rows.length === 0) throw new Refused("budget");
        const scope = `ip:${i.ipHash}`;
        const until = new Date(i.now.getTime() + i.activeMs).toISOString();
        const ip = await tx.query(
          `insert into site_build_quota as q (scope, day, builds, active_until)
           values ($1, $2, 1, $3)
           on conflict (scope, day) do update
             set builds = q.builds + 1, active_until = $3, updated_at = now()
             where q.builds < $4 and (q.active_until is null or q.active_until <= $5)
           returning 1`,
          [scope, i.day, until, i.ipLimit, i.now.toISOString()],
        );
        if (ip.rows.length === 0) {
          const row = await tx.query<{ builds: number }>(
            "select builds from site_build_quota where scope = $1 and day = $2",
            [scope, i.day],
          );
          throw new Refused((row.rows[0]?.builds ?? 0) >= i.ipLimit ? "ip_limit" : "busy");
        }
      });
      return "ok";
    } catch (error) {
      if (error instanceof Refused) return error.result;
      throw error;
    }
  }

  async settle(i: SettleInput): Promise<void> {
    const db = await this.db();
    await db.query(
      `update site_build_quota
         set spent_usd = greatest(0, spent_usd - $2::numeric + $3::numeric), updated_at = now()
       where scope = 'global' and day = $1`,
      [i.day, i.reservedUsd, roundUsd(i.actualUsd)],
    );
    await db.query(
      `update site_build_quota set active_until = null, updated_at = now() where scope = $1 and day = $2`,
      [`ip:${i.ipHash}`, i.day],
    );
  }

  async claimOnce(key: string, day: string): Promise<boolean> {
    const db = await this.db();
    const res = await db.query(
      `insert into site_build_quota (scope, day, builds) values ($1, $2, 1)
       on conflict (scope, day) do nothing returning 1`,
      [`pow:${key}`, day],
    );
    return res.rows.length > 0;
  }

  async purgeBefore(day: string): Promise<number> {
    const db = await this.db();
    const res = await db.query("delete from site_build_quota where day < $1", [day]);
    return res.rowCount ?? 0;
  }
}
