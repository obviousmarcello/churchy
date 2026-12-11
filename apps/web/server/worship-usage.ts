import { huCollator } from "@churchy/contracts";
import { dayWindow } from "@churchy/events";
import { addDays, daysBetween } from "@churchy/hu";
import { can } from "@churchy/policy";
import { hymnalRefLabels } from "@/server/worship";
import type { UsageFact } from "@/lib/worship/usage-report";
import type { WorkspaceEnv } from "@/server/workspace";

/** Longest range one report may cover. */
export const MAX_USAGE_DAYS = 3 * 366;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `?tol=` / `?ig=` as a valid range; default is the last 12 months. `null` when invalid. */
export function usageRange(
  from: string | undefined,
  to: string | undefined,
  today: string,
): { from: string; to: string } | null {
  if (from !== undefined && !DATE.test(from)) return null;
  if (to !== undefined && !DATE.test(to)) return null;
  const range = { from: from ?? addDays(today, -365), to: to ?? today };
  if (range.from > range.to) return null;
  if (daysBetween(range.from, range.to) > MAX_USAGE_DAYS) return null;
  return range;
}

/**
 * Who may read the usage report: the music side (song library, rights). Decided by `can()` only.
 */
export function canViewUsageReport(env: WorkspaceEnv): boolean {
  const resource = { tenantId: env.tenantId };
  return (
    can(env.actor, "song.edit", resource) || can(env.actor, "music.songRights.manage", resource)
  );
}

export interface UsageData {
  readonly facts: readonly UsageFact[];
  readonly songs: readonly { id: string; label: string }[];
  readonly locations: readonly { id: string; name: string }[];
}

/**
 * The usages of the range as report facts (everything unfiltered; the filters are applied by the
 * pure module so the page and the export agree). `rightsLabel` translates a rights status.
 */
export async function loadUsageData(
  env: WorkspaceEnv,
  range: { from: string; to: string },
  rightsLabel: (status: string) => string,
): Promise<UsageData> {
  const { repos, ctx } = env;
  const [usages, songs, hymnals, plans, locations, occurrences] = await Promise.all([
    repos.servicePlans.listSongUsages(ctx, range),
    repos.songs.search(ctx),
    repos.songs.listHymnals(ctx),
    repos.servicePlans.list(ctx),
    repos.locations.list(ctx),
    repos.schedule.listOccurrences(ctx, dayWindow(range.from, range.to)),
  ]);
  const songById = new Map(songs.map((s) => [s.id, s]));
  const planById = new Map(plans.map((p) => [p.id, p]));
  const occById = new Map(occurrences.map((o) => [o.id, o]));
  const locById = new Map(locations.map((l) => [l.id, l.name]));

  const facts: UsageFact[] = [];
  for (const u of usages) {
    const song = songById.get(u.songId);
    const plan = planById.get(u.planId);
    if (!song || !plan) continue;
    const occ = plan.occurrenceId === null ? undefined : occById.get(plan.occurrenceId);
    facts.push({
      songId: song.id,
      planId: plan.id,
      date: u.occurrenceDate,
      planTitle: plan.title,
      locationId: occ?.locationId ?? null,
      locationName: occ ? (locById.get(occ.locationId) ?? null) : null,
      title: song.title,
      hymnalRefs: hymnalRefLabels(song, hymnals).join(", "),
      authors: song.authors,
      copyright: song.copyright,
      rightsStatus: rightsLabel(song.rightsStatus),
    });
  }
  return {
    facts,
    songs: songs
      .map((s) => ({ id: s.id, label: s.title }))
      .sort((a, b) => huCollator.compare(a.label, b.label)),
    locations: locations
      .map((l) => ({ id: l.id, name: l.name }))
      .sort((a, b) => huCollator.compare(a.name, b.name)),
  };
}
