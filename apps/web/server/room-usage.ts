import type { Booking } from "@churchy/contracts";
import { huCollator } from "@churchy/contracts";
import {
  localToInstant,
  usageRows,
  usageTotals,
  type UsageQuery,
  type UsageRow,
  type UsageTotals,
} from "@churchy/booking";
import { addDays, daysBetween } from "@churchy/hu";
import { loadRoomViews } from "@/server/rooms";
import type { WorkspaceEnv } from "@/server/workspace";

/**
 * Room usage report (D-62 AC2, FR-711). The report covers the rooms the actor may approve
 * (`can("booking.approve")` per room, decided in `loadRoomViews`); nobody sees usage of rooms they
 * do not manage. Aggregation is the pure `usageRows` of `@churchy/booking`.
 */

/** Longest range one report may cover. */
export const MAX_REPORT_DAYS = 731;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `?tol=` / `?ig=` as a valid range; the default is the current month so far. `null` when invalid. */
export function reportRange(
  from: string | undefined,
  to: string | undefined,
  today: string,
): { from: string; to: string } | null {
  const range = {
    from: from !== undefined && DATE.test(from) ? from : `${today.slice(0, 8)}01`,
    to: to !== undefined && DATE.test(to) ? to : today,
  };
  if (from !== undefined && !DATE.test(from)) return null;
  if (to !== undefined && !DATE.test(to)) return null;
  if (range.from > range.to) return null;
  if (daysBetween(range.from, range.to) > MAX_REPORT_DAYS) return null;
  return range;
}

export interface RoomUsage {
  readonly query: UsageQuery;
  readonly rows: readonly UsageRow[];
  readonly totals: UsageTotals;
  /** The approved bookings behind the rows, for the detailed export. */
  readonly bookings: readonly Booking[];
  readonly roomName: (id: string) => string;
  readonly teamName: (id: string) => string;
}

/** The usage of the rooms the actor may approve; `null` when they manage none. */
export async function loadRoomUsage(
  env: WorkspaceEnv,
  range: { from: string; to: string },
): Promise<RoomUsage | null> {
  const views = await loadRoomViews(env, { includeInactive: true });
  const reportable = views.filter((v) => v.canApprove);
  if (reportable.length === 0) return null;
  const roomIds = reportable.map((v) => v.room.id);
  const [bookings, teams] = await Promise.all([
    env.repos.bookings.list(env.ctx, {
      from: localToInstant(range.from, "00:00"),
      to: localToInstant(addDays(range.to, 1), "00:00"),
      roomIds,
      statuses: ["approved"],
    }),
    env.repos.teams.list(env.ctx),
  ]);
  const roomNames = new Map(reportable.map((v) => [v.room.id, v.room.name]));
  const teamNames = new Map(teams.map((t) => [t.id, t.name]));
  const query: UsageQuery = { ...range, roomIds };
  const roomName = (id: string) => roomNames.get(id) ?? "";
  const teamName = (id: string) => teamNames.get(id) ?? "";
  const rows = [...usageRows(bookings, query)].sort(
    (a, b) =>
      a.month.localeCompare(b.month) ||
      huCollator.compare(roomName(a.roomId), roomName(b.roomId)) ||
      huCollator.compare(
        a.teamId === null ? "" : teamName(a.teamId),
        b.teamId === null ? "" : teamName(b.teamId),
      ),
  );
  return { query, rows, totals: usageTotals(rows), bookings, roomName, teamName };
}
