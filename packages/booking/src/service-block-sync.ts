import { bookingsOverlap } from "@churchy/contracts";
import type { Occupancy } from "./conflicts";

/** What a stored booking looks like to the sync (a `Booking` fits). */
export type StoredBlock = Occupancy & { readonly serviceOccurrenceId?: string | null };

const blocking = (o: { status: string }): boolean =>
  o.status === "pending" || o.status === "approved";
const key = (o: { roomId: string; startsAt: string }): string =>
  `${o.roomId}|${Date.parse(o.startsAt)}`;

export interface ServiceBlockPlan {
  /** Desired service blocks with no stored counterpart and no clash: to be written. */
  readonly create: readonly Occupancy[];
  /** Stored service blocks (same room and start) whose end, buffers or title changed. */
  readonly update: readonly { readonly bookingId: string; readonly block: Occupancy }[];
  /** Stored service bookings the schedule no longer produces (cancelled or moved services). */
  readonly cancel: readonly string[];
  /**
   * Desired blocks that overlap a user/external booking. Nothing is cancelled automatically
   * (SDD §23.4): the block is not written and the clash is recorded.
   */
  readonly clashes: readonly { readonly block: Occupancy; readonly bookingId: string }[];
}

/**
 * Compares the service blocks the schedule engine produces (`serviceOccupancies`) with the stored
 * bookings of the same window and says what to write (SDD §23.4, D-61 AC3). Pure: the job does
 * the I/O. Only `pending`/`approved` bookings count; a stale service booking is cancelled before
 * its replacement is created, so a moved service never clashes with its own old block.
 */
export function planServiceBlocks(
  desired: readonly Occupancy[],
  stored: readonly StoredBlock[],
): ServiceBlockPlan {
  const live = stored.filter(blocking);
  const storedService = new Map(live.filter((o) => o.source === "service").map((o) => [key(o), o]));
  const others = live.filter((o) => o.source !== "service");
  const wanted = new Set(desired.map(key));

  const cancel = [...storedService.entries()].filter(([k]) => !wanted.has(k)).map(([, o]) => o.id);
  const create: Occupancy[] = [];
  const update: { bookingId: string; block: Occupancy }[] = [];
  const clashes: { block: Occupancy; bookingId: string }[] = [];

  for (const block of desired) {
    const current = storedService.get(key(block));
    const unchanged =
      current !== undefined &&
      Date.parse(current.endsAt) === Date.parse(block.endsAt) &&
      current.bufferBeforeMin === block.bufferBeforeMin &&
      current.bufferAfterMin === block.bufferAfterMin &&
      current.title === block.title;
    if (unchanged) continue;
    const clashing = others.filter((o) => o.roomId === block.roomId && bookingsOverlap(o, block));
    if (clashing.length > 0) {
      for (const o of clashing) clashes.push({ block, bookingId: o.id });
      continue;
    }
    if (current === undefined) create.push(block);
    else update.push({ bookingId: current.id, block });
  }
  return { create, update, cancel, clashes };
}

export interface OpenConflict {
  readonly serviceOccurrenceId: string;
  readonly bookingId: string;
}

/**
 * Open clashes that are over: the user booking is gone (cancelled, rejected, deleted), already in
 * the past, or lies in the synced window and no longer clashes with any desired block (it was
 * moved, or the service changed). Clashes outside the window are left alone.
 */
export function conflictsToResolve(
  open: readonly OpenConflict[],
  currentClashes: readonly OpenConflict[],
  bookings: ReadonlyMap<string, { status: string; startsAt: string; endsAt: string }>,
  window: { from: string; to: string; now: string },
): OpenConflict[] {
  const still = new Set(currentClashes.map((c) => `${c.serviceOccurrenceId}|${c.bookingId}`));
  return open.filter((c) => {
    const booking = bookings.get(c.bookingId);
    if (booking === undefined || !blocking(booking)) return true;
    if (Date.parse(booking.endsAt) <= Date.parse(window.now)) return true;
    const inWindow =
      Date.parse(booking.startsAt) >= Date.parse(window.from) &&
      Date.parse(booking.startsAt) < Date.parse(window.to);
    return inWindow && !still.has(`${c.serviceOccurrenceId}|${c.bookingId}`);
  });
}
