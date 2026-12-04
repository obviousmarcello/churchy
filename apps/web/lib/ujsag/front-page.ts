import type { Event } from "@churchy/contracts";
import type { Occurrence } from "@churchy/events";

/**
 * Pure selection rules of Újság's front page (theme B). The groups module does not exist yet, so
 * "community" is built only from what exists: public events and their recurrence.
 */

type Occ = Occurrence<Event>;

/** How many dated rows "Következő alkalmak" lists beside the lead. */
export const FOLLOWING_ROWS = 4;
/** Most categories the "Rendszeres alkalmaink" row shows as columns. */
export const REGULAR_COLUMNS = 4;
/** Most gatherings one category column names. */
export const REGULAR_PER_COLUMN = 3;

/**
 * The lead gathering: the first upcoming one-off event (a series is the church's rhythm, not
 * news), else the first upcoming occurrence of anything. The events data has no "featured" flag,
 * so the owner's "featured, else next non-service event" rule reduces to the second part until one
 * exists. Occurrences that have ended are skipped.
 */
export function pickLead(occurrences: readonly Occ[], nowMs: number): Occ | null {
  const upcoming = occurrences.filter((o) => o.endMs > nowMs);
  return upcoming.find((o) => o.seriesId === null) ?? upcoming[0] ?? null;
}

/** The dated rows beside the lead: the next occurrences after it, in order. */
export function followingRows(
  occurrences: readonly Occ[],
  lead: Occ | null,
  nowMs: number,
  count: number = FOLLOWING_ROWS,
): Occ[] {
  return occurrences
    .filter(
      (o) => o.endMs > nowMs && !(lead && o.event.id === lead.event.id && o.start === lead.start),
    )
    .slice(0, count);
}

export interface RegularGroup {
  category: string;
  /** The series of this category, by title. */
  series: Event[];
}

const collator = new Intl.Collator("hu");

/**
 * Recurring public events (series masters) grouped by their category, for "Rendszeres alkalmaink".
 * Series without a category are left out (there is nothing to group them under). Categories and
 * the series inside them sort by Hungarian collation; at most {@link REGULAR_COLUMNS} categories
 * with {@link REGULAR_PER_COLUMN} series each, the largest groups first so the row reads as the
 * church's main rhythms. Override children are not series.
 */
export function regularGroups(events: readonly Event[]): RegularGroup[] {
  const byCategory = new Map<string, Event[]>();
  for (const event of events) {
    if (event.rrule === null || event.parentEventId !== null || !event.category) continue;
    const list = byCategory.get(event.category) ?? [];
    list.push(event);
    byCategory.set(event.category, list);
  }
  return [...byCategory.entries()]
    .sort(([a, as], [b, bs]) => bs.length - as.length || collator.compare(a, b))
    .slice(0, REGULAR_COLUMNS)
    .sort(([a], [b]) => collator.compare(a, b))
    .map(([category, series]) => ({
      category,
      series: [...series]
        .sort((a, b) => collator.compare(a.title, b.title))
        .slice(0, REGULAR_PER_COLUMN),
    }));
}
