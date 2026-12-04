import { addDays, isoWeekday } from "@churchy/hu";
import type { ScheduleDay, Service } from "@churchy/schedule";

/**
 * The service ribbon of Újság (theme B), the answer to "when is the next service?" on every page:
 * what is left of today, and the next Sunday. Pure: the days are resolved by the schedule engine
 * and the clock is a parameter, so the ribbon is right after midnight without any edit.
 */

/** Days the ribbon looks ahead for the next Sunday (today plus a full week). */
export const RIBBON_LOOKAHEAD_DAYS = 7;
/** Most services one group names (the rest is on the schedule page). */
export const RIBBON_GROUP_SIZE = 3;

export interface RibbonService {
  id: string;
  time: string;
  label: string;
  status: Service["status"];
  /** The regular time a changed service replaces, written struck. */
  originalTime: string | null;
}

export interface RibbonGroup {
  date: string;
  /** ISO weekday (1 = Monday … 7 = Sunday). */
  weekday: number;
  kind: "today" | "tomorrow" | "day";
  services: RibbonService[];
  /** Services of the day beyond {@link RIBBON_GROUP_SIZE}. */
  more: number;
}

const live = (service: Service) => service.status !== "cancelled";

function toGroup(
  day: ScheduleDay,
  kind: RibbonGroup["kind"],
  services: readonly Service[],
  label: (service: Service) => string,
): RibbonGroup {
  return {
    date: day.date,
    weekday: day.weekday,
    kind,
    services: services.slice(0, RIBBON_GROUP_SIZE).map((service) => ({
      id: service.id,
      time: service.time,
      label: label(service),
      status: service.status,
      originalTime:
        service.status === "modified" && service.original && service.original.time !== service.time
          ? service.original.time
          : null,
    })),
    more: Math.max(0, services.length - RIBBON_GROUP_SIZE),
  };
}

/**
 * Up to two groups: the services of today that have not ended, then the next Sunday's (strictly
 * after today). When there is no Sunday in range, or it has no services, the next day that has
 * services stands in. Cancelled services stay visible (struck) so the ribbon never promises a
 * service that is not held; a day with only cancelled services is still named.
 */
export function buildRibbon(
  days: readonly ScheduleDay[],
  options: { today: string; nowMs: number; label: (service: Service) => string },
): RibbonGroup[] {
  const { today, nowMs, label } = options;
  const groups: RibbonGroup[] = [];

  const todayDay = days.find((d) => d.date === today);
  if (todayDay) {
    const left = todayDay.services.filter((s) => Date.parse(s.endsAt) >= nowMs);
    if (left.length > 0) groups.push(toGroup(todayDay, "today", left, label));
  }

  const later = days.filter((d) => d.date > today && d.services.length > 0);
  const sunday = later.find((d) => isoWeekday(d.date) === 7);
  const tomorrow = addDays(today, 1);
  const pick = sunday ?? later.find((d) => d.services.some(live)) ?? later[0];
  if (pick) {
    groups.push(toGroup(pick, pick.date === tomorrow ? "tomorrow" : "day", pick.services, label));
  }

  return groups;
}
