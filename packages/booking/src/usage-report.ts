import type { Booking } from "@churchy/contracts";
import { formatDateShort, formatDecimal, monthName } from "@churchy/hu";
import { localParts, localToInstant } from "./time";

/** One row of the usage report: a room, a team and a Budapest month. */
export interface UsageRow {
  /** `YYYY-MM`, Budapest month of the booking's start. */
  readonly month: string;
  readonly roomId: string;
  /** `null` for bookings without a team. */
  readonly teamId: string | null;
  readonly bookings: number;
  /** Booked hours, buffers excluded. */
  readonly hours: number;
}

export interface UsageQuery {
  /** Budapest civil dates, inclusive. */
  readonly from: string;
  readonly to: string;
  /** Rooms to report on (permission-filtered by the caller). */
  readonly roomIds?: readonly string[];
  /** Service blocks are not usage by people; off by default. */
  readonly includeService?: boolean;
}

/**
 * Aggregates approved bookings starting in `[from, to]` per month, room and team (D-62 AC2). The
 * hours of a booking are attributed to the month it starts in. Sorted by month, then room id, then
 * team id (the caller re-sorts by names).
 */
export function usageRows(bookings: readonly Booking[], query: UsageQuery): UsageRow[] {
  const from = Date.parse(localToInstant(query.from, "00:00"));
  const to = Date.parse(localToInstant(query.to, "23:59")) + 60_000;
  const rooms = query.roomIds === undefined ? null : new Set(query.roomIds);
  const groups = new Map<string, { row: Omit<UsageRow, "bookings" | "hours">; n: number; ms: number }>();
  for (const b of bookings) {
    if (b.status !== "approved") continue;
    if (b.source === "service" && query.includeService !== true) continue;
    if (rooms !== null && !rooms.has(b.roomId)) continue;
    const start = Date.parse(b.startsAt);
    if (start < from || start >= to) continue;
    const month = localParts(start).date.slice(0, 7);
    const k = `${month}|${b.roomId}|${b.teamId ?? ""}`;
    const group = groups.get(k) ?? {
      row: { month, roomId: b.roomId, teamId: b.teamId },
      n: 0,
      ms: 0,
    };
    group.n += 1;
    group.ms += Date.parse(b.endsAt) - start;
    groups.set(k, group);
  }
  return [...groups.values()]
    .map((g) => ({ ...g.row, bookings: g.n, hours: Math.round((g.ms / 3_600_000) * 100) / 100 }))
    .sort(
      (a, b) =>
        a.month.localeCompare(b.month) ||
        a.roomId.localeCompare(b.roomId) ||
        (a.teamId ?? "").localeCompare(b.teamId ?? ""),
    );
}

export interface UsageTotals {
  readonly bookings: number;
  readonly hours: number;
}

export function usageTotals(rows: readonly UsageRow[]): UsageTotals {
  return {
    bookings: rows.reduce((sum, r) => sum + r.bookings, 0),
    hours: Math.round(rows.reduce((sum, r) => sum + r.hours, 0) * 100) / 100,
  };
}

/** `2026. december` for a `YYYY-MM` month. */
export function formatUsageMonth(month: string): string {
  const [year, m] = month.split("-");
  return `${year}. ${monthName(Number(m))}`;
}

export interface UsageCsvLabels {
  readonly month: string;
  readonly room: string;
  readonly team: string;
  readonly bookings: string;
  readonly hours: string;
  readonly total: string;
  readonly noTeam: string;
}

/**
 * Rows of the CSV: a header, one line per `UsageRow` (month, room name, team name, bookings, hours
 * with a decimal comma) and a totals line. Names are resolved by the caller.
 */
export function usageCsvRows(
  rows: readonly UsageRow[],
  names: { room(id: string): string; team(id: string): string },
  labels: UsageCsvLabels,
): string[][] {
  const totals = usageTotals(rows);
  return [
    [labels.month, labels.room, labels.team, labels.bookings, labels.hours],
    ...rows.map((r) => [
      formatUsageMonth(r.month),
      names.room(r.roomId),
      r.teamId === null ? labels.noTeam : names.team(r.teamId),
      String(r.bookings),
      formatDecimal(r.hours, { fractionDigits: 2 }),
    ]),
    [labels.total, "", "", String(totals.bookings), formatDecimal(totals.hours, { fractionDigits: 2 })],
  ];
}

/** Rows of the detailed CSV: one line per booking (date, times, room, team, title, attendees). */
export interface UsageDetailLabels {
  readonly date: string;
  readonly from: string;
  readonly to: string;
  readonly room: string;
  readonly team: string;
  readonly title: string;
  readonly attendees: string;
  readonly noTeam: string;
}

export function usageDetailRows(
  bookings: readonly Booking[],
  query: UsageQuery,
  names: { room(id: string): string; team(id: string): string },
  labels: UsageDetailLabels,
): string[][] {
  const from = Date.parse(localToInstant(query.from, "00:00"));
  const to = Date.parse(localToInstant(query.to, "23:59")) + 60_000;
  const rooms = query.roomIds === undefined ? null : new Set(query.roomIds);
  const picked = bookings
    .filter(
      (b) =>
        b.status === "approved" &&
        (b.source !== "service" || query.includeService === true) &&
        (rooms === null || rooms.has(b.roomId)) &&
        Date.parse(b.startsAt) >= from &&
        Date.parse(b.startsAt) < to,
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  return [
    [labels.date, labels.from, labels.to, labels.room, labels.team, labels.title, labels.attendees],
    ...picked.map((b) => [
      formatDateShort(localParts(b.startsAt).date),
      localParts(b.startsAt).time,
      localParts(b.endsAt).time,
      names.room(b.roomId),
      b.teamId === null ? labels.noTeam : names.team(b.teamId),
      b.title,
      b.attendees === null ? "" : String(b.attendees),
    ]),
  ];
}

const FORMULA_START = /^[=+\-@\t\r]/;
const NUMBER_LIKE = /^-?\d+(,\d+)?$/;

/**
 * Hungarian Excel CSV: UTF-8 with BOM, `;` separator, CRLF lines, cells with `;`, quotes or line
 * breaks quoted. Text that Excel would run as a formula gets a leading apostrophe.
 */
export function toExcelCsv(rows: readonly (readonly string[])[]): string {
  const cell = (value: string): string => {
    const safe = FORMULA_START.test(value) && !NUMBER_LIKE.test(value) ? `'${value}` : value;
    return /[;"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return `﻿${rows.map((r) => r.map(cell).join(";")).join("\r\n")}\r\n`;
}
