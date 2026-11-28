import { DbDraftStore, DbQuotaStore, platformDbEnabled } from "@/server/platform-db";
import { utcDay } from "@/server/site-builder/public/token";

/**
 * Deletes the site builder drafts that expired without being applied (hourly). Uses the platform
 * connection (`DATABASE_URL_PLATFORM`): `site_drafts` is a platform table the app role cannot touch.
 * Returns the number of drafts removed; without a platform connection there is nothing to do.
 * The log carries the count only.
 */
export async function purgeSiteDrafts(now: Date = new Date()): Promise<number> {
  if (!platformDbEnabled()) return 0;
  const removed = await new DbDraftStore("worker").purgeExpired(now);
  // The public builder's daily counters and spent proof-of-work nonces older than two days.
  await new DbQuotaStore().purgeBefore(utcDay(new Date(now.getTime() - 2 * 86_400_000)));
  return removed;
}
