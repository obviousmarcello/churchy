/**
 * Hold expiry (D-60 AC4, SDD §23.2). Every 5 minutes: pending booking requests whose hold
 * (`holdExpiresAt`, set from the room's `holdHours`) has passed are cancelled through
 * `BookingRepo.expireHolds`, and their requesters are told the request lapsed (template
 * `booking.holdExpired`: room, time and a link, nothing else). The notification is optional in the
 * SDD ("pending expires → cancelled"); it is sent because a silently vanished request would leave
 * the requester waiting.
 *
 * Idempotent: a request is only notified when it is cancelled by this run (re-read after the
 * expiry), and `notify()` claims `rooms-hold-expiry:<bookingId>` through `jobMarkers`.
 */
import type { Booking } from "@churchy/contracts";
import type { JobContext, JobResult } from "./runner";
import type { WorkspaceJob } from "./registry";
import { notify } from "../../notify";

const QUEUE = "rooms-hold-expiry";

async function runHoldExpiry(job: JobContext): Promise<JobResult> {
  const { ctx, repos, now } = job;
  const at = now.toISOString();
  const lapsed = await repos.bookings.listExpiredHolds(ctx, at);
  if (lapsed.length === 0) return { done: 0 };

  await repos.bookings.expireHolds(ctx, at);

  const rooms = new Map((await repos.rooms.list(ctx)).map((r) => [r.id, r.name]));
  let done = 0;
  let failed = 0;
  for (const booking of lapsed) {
    try {
      // Decided or cancelled meanwhile: the request did not lapse, nobody is told.
      const after = await repos.bookings.get(ctx, booking.id);
      if (after === null || after.status !== "cancelled") continue;
      done += 1;
      await tellRequester(job, booking, rooms.get(booking.roomId) ?? "");
    } catch {
      failed += 1;
    }
  }
  return { done, failed };
}

async function tellRequester(job: JobContext, booking: Booking, roomName: string): Promise<void> {
  if (booking.requestedByPersonId === null) return;
  await notify(job, {
    kind: "bookingDecided",
    recipients: [{ kind: "person", personId: booking.requestedByPersonId }],
    template: "booking.holdExpired",
    params: { bookingId: booking.id, room: roomName, startsAt: booking.startsAt },
    link: `/munkater/foglalas/${booking.id}`,
    dedupeKey: `${QUEUE}:${booking.id}`,
  });
}

export const roomHoldExpiryJob: WorkspaceJob = {
  queue: QUEUE,
  cron: "*/5 * * * *",
  run: runHoldExpiry,
};
