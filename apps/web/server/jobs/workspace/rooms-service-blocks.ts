/**
 * Service blocks (D-61 AC3, SDD §23.4). Every 5 minutes the schedule engine's services of the next
 * 8 weeks are turned into approved `source = 'service'` bookings on the rooms the tenant mapped to
 * them (with the mapping's buffers), so the database's exclusion constraint keeps new user
 * bookings off those rooms. A schedule change therefore reaches the rooms within 5 minutes:
 * cancelled or moved services lose their block, changed ones are updated.
 *
 * Nothing is ever cancelled to make room: a block that overlaps a user booking is NOT written; the
 * clash is stored (`recordServiceConflict`, table `booking_conflicts`), the room's managers get a
 * `bookingConflict` notification (once per clash) and the next run retries the block. A clash that
 * no longer exists (the booking was moved or cancelled) is marked resolved.
 *
 * The 12-month view of the board is still computed live from the schedule (`loadOccupancy`); only
 * the near horizon is materialized, which is where bookings are made in practice.
 *
 * What is due is decided by the pure `planServiceBlocks` / `conflictsToResolve` in
 * `@churchy/booking`.
 */
import {
  ContractError,
  type Booking,
  type Room,
  type ServiceOccurrence,
} from "@churchy/contracts";
import {
  conflictsToResolve,
  localToInstant,
  planServiceBlocks,
  serviceOccupancies,
  type Occupancy,
  type OpenConflict,
} from "@churchy/booking";
import { addDays, todayInBudapest } from "@churchy/hu";
import { resolve, type Service } from "@churchy/schedule";
import { scheduleInput } from "@/lib/service-schedule/view";
import type { JobContext, JobResult } from "./runner";
import type { WorkspaceJob } from "./registry";
import { roomManagerRecipients } from "./rooms-recipients";
import { notify } from "../../notify";

const QUEUE = "rooms-service-blocks";
/** How far ahead blocks are materialized: 8 weeks, like the service occurrences (SDD §24.1). */
export const SERVICE_BLOCK_HORIZON_DAYS = 56;

/** The service behind an occupancy id `svc:<serviceId>:<roomId>`. */
function serviceOf(block: Occupancy, byId: ReadonlyMap<string, Service>): Service | undefined {
  const id = block.id.slice("svc:".length, block.id.length - block.roomId.length - 1);
  return byId.get(id);
}

async function runServiceBlocks(job: JobContext): Promise<JobResult> {
  const { ctx, repos, now } = job;
  const today = todayInBudapest(now);
  const lastDay = addDays(today, SERVICE_BLOCK_HORIZON_DAYS - 1);
  const window = {
    from: localToInstant(today, "00:00"),
    to: localToInstant(addDays(lastDay, 1), "00:00"),
    now: now.toISOString(),
  };

  const [rooms, locations, data, mappings, listed, open] = await Promise.all([
    repos.rooms.list(ctx, { activeOnly: true }),
    repos.locations.list(ctx),
    repos.schedule.getScheduleData(ctx),
    repos.rooms.listServiceBlocks(ctx),
    repos.bookings.list(ctx, {
      from: window.from,
      to: window.to,
      statuses: ["pending", "approved"],
    }),
    repos.bookings.listServiceConflicts(ctx),
  ]);
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const services = resolve(scheduleInput({ locations, data }), today, lastDay);
  const serviceById = new Map(services.map((s) => [s.id, s]));
  const desired = serviceOccupancies(services, mappings).filter((o) => roomById.has(o.roomId));
  // Service blocks that started before the window are not ours to judge; user bookings all count.
  const stored = listed.filter(
    (b) =>
      Date.parse(b.endsAt) > Date.parse(window.from) &&
      (b.source !== "service" || Date.parse(b.startsAt) >= Date.parse(window.from)),
  );
  const plan = planServiceBlocks(desired, stored);

  const occurrences = new Map<string, ServiceOccurrence>();
  const occurrenceOf = async (block: Occupancy): Promise<ServiceOccurrence | null> => {
    const service = serviceOf(block, serviceById);
    if (service === undefined) return null;
    const known = occurrences.get(service.id);
    if (known !== undefined) return known;
    const occurrence = await repos.schedule.ensureOccurrence(ctx, {
      locationId: service.locationId,
      startsAt: service.startsAt,
      serviceType: service.serviceType,
      ruleId: service.ruleId,
      exceptionId: service.exceptionId,
    });
    occurrences.set(service.id, occurrence);
    return occurrence;
  };

  const clashes: { block: Occupancy; bookingId: string }[] = [...plan.clashes];
  let done = 0;
  let failed = 0;
  const attempt = async (work: () => Promise<void>, block?: Occupancy) => {
    try {
      await work();
      done += 1;
    } catch (error) {
      // A concurrent user booking won the slot between reading and writing: treat as a clash.
      const bookingId =
        error instanceof ContractError &&
        error.code === "CONFLICT" &&
        typeof error.details.conflictingBookingId === "string"
          ? error.details.conflictingBookingId
          : undefined;
      if (block !== undefined && bookingId !== undefined && bookingId !== "simulated") {
        clashes.push({ block, bookingId });
      } else {
        failed += 1;
      }
    }
  };

  // Stale blocks go first, so a moved service never clashes with its own old block.
  for (const id of plan.cancel) await attempt(async () => void (await repos.bookings.cancel(ctx, id)));
  for (const { bookingId, block } of plan.update) {
    await attempt(
      async () =>
        void (await repos.bookings.update(ctx, bookingId, {
          endsAt: block.endsAt,
          bufferBeforeMin: block.bufferBeforeMin,
          bufferAfterMin: block.bufferAfterMin,
          title: block.title,
        })),
      block,
    );
  }
  for (const block of plan.create) {
    await attempt(async () => {
      const occurrence = await occurrenceOf(block);
      await repos.bookings.create(ctx, {
        roomId: block.roomId,
        startsAt: block.startsAt,
        endsAt: block.endsAt,
        bufferBeforeMin: block.bufferBeforeMin,
        bufferAfterMin: block.bufferAfterMin,
        status: "approved",
        title: block.title,
        source: "service",
        serviceOccurrenceId: occurrence?.id ?? null,
      });
    }, block);
  }

  const current: OpenConflict[] = [];
  for (const { block, bookingId } of clashes) {
    try {
      const occurrence = await occurrenceOf(block);
      if (occurrence === null) continue;
      current.push({ serviceOccurrenceId: occurrence.id, bookingId });
      const { conflict, created } = await repos.bookings.recordServiceConflict(ctx, {
        serviceOccurrenceId: occurrence.id,
        bookingId,
      });
      if (!created) continue;
      done += 1;
      await tellManagers(job, roomById.get(block.roomId), block, bookingId, conflict.detectedAt);
    } catch {
      failed += 1;
    }
  }

  // Clashes that are over: the booking was moved, cancelled or the service changed.
  const bookingsById = new Map<string, Pick<Booking, "status" | "startsAt" | "endsAt">>();
  for (const c of open) {
    const booking = await repos.bookings.get(ctx, c.bookingId);
    if (booking !== null) bookingsById.set(booking.id, booking);
  }
  for (const c of conflictsToResolve(open, current, bookingsById, window)) {
    try {
      if (await repos.bookings.resolveServiceConflict(ctx, c)) done += 1;
    } catch {
      failed += 1;
    }
  }
  return { done, failed };
}

async function tellManagers(
  job: JobContext,
  room: Room | undefined,
  block: Occupancy,
  bookingId: string,
  detectedAt: string,
): Promise<void> {
  if (room === undefined) return;
  await notify(job, {
    kind: "bookingConflict",
    recipients: roomManagerRecipients(room),
    template: "booking.conflict",
    params: { room: room.name, service: block.title.slice(0, 120), startsAt: block.startsAt },
    link: `/munkater/foglalas/${bookingId}`,
    dedupeKey: `${QUEUE}:${block.id}:${bookingId}:${detectedAt}`,
  });
}

export const roomServiceBlocksJob: WorkspaceJob = {
  queue: QUEUE,
  cron: "*/5 * * * *",
  run: runServiceBlocks,
};

