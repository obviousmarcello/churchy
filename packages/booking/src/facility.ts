import type { Booking, Room } from "@churchy/contracts";
import { addDays } from "@churchy/hu";
import { localParts, localToInstant } from "./time";

/** One line of the facility daily list (SDD §23.5, D-62 AC1). */
export interface DailyListEntry {
  readonly bookingId: string;
  readonly roomId: string;
  readonly startsAt: string;
  readonly endsAt: string;
  /** `startsAt` minus the setup buffer: when the room has to be unlocked / prepared. */
  readonly unlockAt: string;
  readonly title: string;
  readonly attendees: number | null;
  readonly setupNotes: string | null;
  readonly source: Booking["source"];
}

/**
 * The approved bookings that touch the Budapest civil `date`, by start. Service blocks are
 * included (facility staff open the building for them); pending and cancelled bookings are not.
 */
export function dailyListEntries(bookings: readonly Booking[], date: string): DailyListEntry[] {
  const dayStart = Date.parse(localToInstant(date, "00:00"));
  const dayEnd = Date.parse(localToInstant(addDays(date, 1), "00:00"));
  return bookings
    .filter(
      (b) =>
        b.status === "approved" &&
        Date.parse(b.startsAt) < dayEnd &&
        Date.parse(b.endsAt) > dayStart,
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id))
    .map((b) => ({
      bookingId: b.id,
      roomId: b.roomId,
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      unlockAt: new Date(Date.parse(b.startsAt) - b.bufferBeforeMin * 60_000).toISOString(),
      title: b.title,
      attendees: b.attendees,
      setupNotes: b.setupNotes,
      source: b.source,
    }));
}

export interface DailyListGroup {
  /** Person to send to; `null` collects the rooms nobody manages (sent to the room-manager mailbox). */
  readonly personId: string | null;
  readonly entries: readonly DailyListEntry[];
}

/**
 * Splits the day's entries by recipient: every manager gets the entries of the rooms they manage;
 * rooms without a manager go to the `null` group. Groups without entries are left out.
 */
export function groupDailyLists(
  entries: readonly DailyListEntry[],
  rooms: readonly Pick<Room, "id" | "managerPersonIds">[],
): DailyListGroup[] {
  const managers = new Map(rooms.map((r) => [r.id, r.managerPersonIds]));
  const byPerson = new Map<string | null, DailyListEntry[]>();
  for (const entry of entries) {
    const ids = managers.get(entry.roomId) ?? [];
    for (const personId of ids.length > 0 ? ids : [null]) {
      const list = byPerson.get(personId) ?? [];
      list.push(entry);
      byPerson.set(personId, list);
    }
  }
  return [...byPerson.entries()].map(([personId, list]) => ({ personId, entries: list }));
}

/** Longest encoded list; the rest is counted in `more` (the outbox allows 3,000 characters). */
const MAX_ENCODED = 2800;
const MAX_NOTE = 160;
const MAX_TITLE = 80;

const clean = (value: string, max: number): string => {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/**
 * Compact text form of a list for the `booking.dailyList` email param `list`: one line per
 * booking, fields separated by a tab: `HH:MM–HH:MM`, unlock `HH:MM`, room name, title, attendees
 * (empty when unknown), setup notes. The template decodes it. Lines that do not fit are dropped
 * and counted in `omitted`.
 */
export function encodeDailyList(
  entries: readonly DailyListEntry[],
  roomName: (roomId: string) => string,
): { list: string; omitted: number } {
  const lines: string[] = [];
  let length = 0;
  let omitted = 0;
  for (const e of entries) {
    const line = [
      `${localParts(e.startsAt).time}–${localParts(e.endsAt).time}`,
      localParts(e.unlockAt).time,
      clean(roomName(e.roomId), MAX_TITLE),
      clean(e.title, MAX_TITLE),
      e.attendees === null ? "" : String(e.attendees),
      clean(e.setupNotes ?? "", MAX_NOTE),
    ].join("\t");
    if (length + line.length + 1 > MAX_ENCODED) {
      omitted += 1;
      continue;
    }
    lines.push(line);
    length += line.length + 1;
  }
  return { list: lines.join("\n"), omitted };
}
