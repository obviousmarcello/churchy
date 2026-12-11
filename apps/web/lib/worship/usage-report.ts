import { huCollator } from "@churchy/contracts";
import { formatDateShort } from "@churchy/hu";

/**
 * Song usage report (D-70 AC2): pure aggregation and CSV rows over `song_usages`. The page and the
 * CSV route read the usages through the repository, resolve names and hymnal references, and pass
 * flat facts in here, so the figures on screen and in the export come from one place.
 */

/** One usage with everything the report shows, already resolved by the caller. */
export interface UsageFact {
  readonly songId: string;
  readonly planId: string;
  /** Budapest civil date of the service, `YYYY-MM-DD`. */
  readonly date: string;
  readonly planTitle: string;
  /** Location of the service; null for plans of an event. */
  readonly locationId: string | null;
  readonly locationName: string | null;
  readonly title: string;
  /** `ÉE 101, RÉ 42`; empty without a hymnal reference. */
  readonly hymnalRefs: string;
  readonly authors: string | null;
  readonly copyright: string | null;
  /** Already translated, e.g. `Közkincs`. */
  readonly rightsStatus: string;
}

export interface UsageFilter {
  readonly songId?: string;
  readonly locationId?: string;
}

/** Facts passing the filter. */
export function filterUsages(
  facts: readonly UsageFact[],
  filter: UsageFilter,
): readonly UsageFact[] {
  return facts.filter(
    (f) =>
      (filter.songId === undefined || f.songId === filter.songId) &&
      (filter.locationId === undefined || f.locationId === filter.locationId),
  );
}

/** One song of the report: how often and when it was used in the range. */
export interface SongUsageRow {
  readonly songId: string;
  readonly title: string;
  readonly hymnalRefs: string;
  readonly authors: string | null;
  readonly copyright: string | null;
  readonly rightsStatus: string;
  readonly count: number;
  readonly firstDate: string;
  /** The last service date in the range. */
  readonly lastDate: string;
}

/** Per-song counts, most used first, then by title (Hungarian collation). */
export function aggregateUsages(facts: readonly UsageFact[]): SongUsageRow[] {
  const bySong = new Map<string, SongUsageRow>();
  for (const f of facts) {
    const prev = bySong.get(f.songId);
    bySong.set(
      f.songId,
      prev === undefined
        ? {
            songId: f.songId,
            title: f.title,
            hymnalRefs: f.hymnalRefs,
            authors: f.authors,
            copyright: f.copyright,
            rightsStatus: f.rightsStatus,
            count: 1,
            firstDate: f.date,
            lastDate: f.date,
          }
        : {
            ...prev,
            count: prev.count + 1,
            firstDate: f.date < prev.firstDate ? f.date : prev.firstDate,
            lastDate: f.date > prev.lastDate ? f.date : prev.lastDate,
          },
    );
  }
  return [...bySong.values()].sort(
    (a, b) => b.count - a.count || huCollator.compare(a.title, b.title),
  );
}

/** Detail rows: newest service first, then by title. */
export function detailUsages(facts: readonly UsageFact[]): UsageFact[] {
  return [...facts].sort(
    (a, b) => b.date.localeCompare(a.date) || huCollator.compare(a.title, b.title),
  );
}

export function totalUsages(rows: readonly SongUsageRow[]): number {
  return rows.reduce((sum, r) => sum + r.count, 0);
}

export interface SummaryCsvLabels {
  readonly title: string;
  readonly hymnalRefs: string;
  readonly authors: string;
  readonly copyright: string;
  readonly rightsStatus: string;
  readonly count: string;
  readonly firstUsed: string;
  readonly lastUsed: string;
  readonly total: string;
}

/** CSV rows of the per-song summary: a header, one line per song and a totals line. */
export function summaryCsvRows(
  rows: readonly SongUsageRow[],
  labels: SummaryCsvLabels,
): string[][] {
  return [
    [
      labels.title,
      labels.hymnalRefs,
      labels.authors,
      labels.copyright,
      labels.rightsStatus,
      labels.count,
      labels.firstUsed,
      labels.lastUsed,
    ],
    ...rows.map((r) => [
      r.title,
      r.hymnalRefs,
      r.authors ?? "",
      r.copyright ?? "",
      r.rightsStatus,
      String(r.count),
      formatDateShort(r.firstDate),
      formatDateShort(r.lastDate),
    ]),
    [labels.total, "", "", "", "", String(totalUsages(rows)), "", ""],
  ];
}

export interface DetailCsvLabels {
  readonly date: string;
  readonly title: string;
  readonly hymnalRefs: string;
  readonly authors: string;
  readonly copyright: string;
  readonly rightsStatus: string;
  readonly plan: string;
  readonly location: string;
}

/** CSV rows of the detailed export: one line per usage. */
export function detailCsvRows(facts: readonly UsageFact[], labels: DetailCsvLabels): string[][] {
  return [
    [
      labels.date,
      labels.title,
      labels.hymnalRefs,
      labels.authors,
      labels.copyright,
      labels.rightsStatus,
      labels.plan,
      labels.location,
    ],
    ...detailUsages(facts).map((f) => [
      formatDateShort(f.date),
      f.title,
      f.hymnalRefs,
      f.authors ?? "",
      f.copyright ?? "",
      f.rightsStatus,
      f.planTitle,
      f.locationName ?? "",
    ]),
  ];
}
