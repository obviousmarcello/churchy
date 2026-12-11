/**
 * DB adapter of module `bookings` (`BookingRepo`, SDD §23, NFR-15, D-57): conflict-free room
 * bookings. Internal data: anonymous contexts get empty results.
 *
 * **No double booking, by the database.** Two bookings of one room can never occupy overlapping
 * `blocked_period`s (`[starts - before, ends + after)`, buffers included) while `pending` or
 * `approved`: the exclusion constraint `bookings_no_overlap` (`EXCLUDE USING gist (room_id WITH =,
 * blocked_period WITH &&) WHERE status IN ('pending','approved')`, migration 0002) is the guard, so
 * two concurrent transactions cannot both win whatever the isolation level. The adapter only
 * turns the violation (`23P01`) into the contract's `CONFLICT` with the clashing booking's id:
 * every write that can clash runs inside a savepoint, and after a violation the clashing row is
 * looked up in the same transaction. A pre-check gives the common (non-racing) case the same
 * answer without a failed statement. `bookings_conflict.test` in `bookings.db.test.ts` proves it
 * with parallel transactions.
 *
 * Service blocks (§23.4): the job (`apps/web/server/jobs/workspace/rooms-service-blocks.ts`) writes
 * `source = 'service'` bookings through `create`/`update`/`cancel` and records clashes with
 * `recordServiceConflict` / `resolveServiceConflict` (the `booking_conflicts` table, migration 0001).
 *
 * Not in the adapter (later slice): the booking notifications of the mock (outbox, D-54); the jobs
 * send them through `notify()`.
 */
import {
  BookingInputSchema,
  BookingSchema,
  BookingSeriesInputSchema,
  IsoDateTimeSchema,
  conflict,
  parseInput,
  validationError,
  type Booking,
  type BookingConflict,
  type BookingRepo,
  type BookingSeries,
  type BookingStatus,
} from "@churchy/contracts";
import { and, asc, eq, gt, inArray, isNull, lt, lte, ne, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client";
import { bookingConflicts, bookingSeries, bookings, rooms, serviceOccurrences } from "../schema";
import {
  asUuid,
  expectRow,
  isoInstant,
  isoInstantOrNull,
  requireUuid,
  type DbAdapterBase,
} from "./base";
import { isPgState, staffRead } from "./shared";

type Row = typeof bookings.$inferSelect;
type SeriesRow = typeof bookingSeries.$inferSelect;

const BLOCKING = ["pending", "approved"] as const;
const ENTITY = "Booking";

function toBooking(row: Row): Booking {
  return {
    id: row.id,
    tenantId: row.tenantId,
    roomId: row.roomId,
    startsAt: isoInstant(row.startsAt),
    endsAt: isoInstant(row.endsAt),
    bufferBeforeMin: row.bufferBeforeMin,
    bufferAfterMin: row.bufferAfterMin,
    status: row.status as BookingStatus, // the pg enum is generated from BookingStatusSchema
    seriesId: row.seriesId,
    eventId: row.eventId,
    serviceOccurrenceId: row.serviceOccurrenceId,
    teamId: row.teamId,
    title: row.title,
    purpose: row.purpose,
    attendees: row.attendees,
    setupNotes: row.setupNotes,
    requestedByPersonId: row.requestedByPersonId,
    decidedByPersonId: row.decidedByPersonId,
    decidedAt: isoInstantOrNull(row.decidedAt),
    holdExpiresAt: isoInstantOrNull(row.holdExpiresAt),
    source: row.source as Booking["source"],
    createdAt: isoInstant(row.createdAt),
  };
}

function toConflict(r: typeof bookingConflicts.$inferSelect): BookingConflict {
  return {
    tenantId: r.tenantId,
    serviceOccurrenceId: r.serviceOccurrenceId,
    bookingId: r.bookingId,
    detectedAt: isoInstant(r.detectedAt),
    resolvedAt: isoInstantOrNull(r.resolvedAt),
  };
}

function toSeries(row: SeriesRow): BookingSeries {
  return {
    id: row.id,
    tenantId: row.tenantId,
    roomId: row.roomId,
    rrule: row.rrule,
    dtstart: isoInstant(row.dtstart),
    durationMin: row.durationMin,
    title: row.title,
    purpose: row.purpose,
    teamId: row.teamId,
    requestedByPersonId: row.requestedByPersonId,
  };
}

/** An ISO instant as the canonical UTC string Postgres accepts for `timestamptz`. */
const utc = (iso: string) => new Date(iso).toISOString();

type Slot = {
  roomId: string;
  startsAt: string;
  endsAt: string;
  bufferBeforeMin: number;
  bufferAfterMin: number;
};

/** Optional references of a booking, validated as uuids (a foreign tenant's row fails the composite FK). */
function refs(data: {
  eventId: string | null;
  serviceOccurrenceId: string | null;
  teamId: string | null;
  requestedByPersonId: string | null;
}) {
  const id = (value: string | null, entity: string) =>
    value === null ? null : requireUuid(value, entity);
  return {
    eventId: id(data.eventId, "Event"),
    serviceOccurrenceId: id(data.serviceOccurrenceId, "ServiceOccurrence"),
    teamId: id(data.teamId, "Team"),
    requestedByPersonId: id(data.requestedByPersonId, "Person"),
  };
}

export function dbBookings(base: DbAdapterBase): BookingRepo {
  /** The blocking booking of `slot.roomId` overlapping the slot's blocked period, if any. */
  const clashOf = async (
    tx: Tx,
    tenantId: string,
    slot: Slot,
    ignoreId?: string,
  ): Promise<string | undefined> => {
    const blocked = sql`public.booking_blocked_period(${utc(slot.startsAt)}::timestamptz, ${utc(slot.endsAt)}::timestamptz, ${slot.bufferBeforeMin}::int, ${slot.bufferAfterMin}::int)`;
    const where: SQL[] = [
      eq(bookings.tenantId, tenantId),
      eq(bookings.roomId, slot.roomId),
      inArray(bookings.status, [...BLOCKING]),
      sql`${bookings.blockedPeriod} && ${blocked}`,
    ];
    if (ignoreId !== undefined) where.push(ne(bookings.id, ignoreId));
    const rows = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(...where))
      .orderBy(asc(bookings.startsAt), asc(bookings.id))
      .limit(1);
    return rows[0]?.id;
  };

  /**
   * Runs `write` in a savepoint. A blocking booking that clashes — found by the pre-check or
   * raised by the exclusion constraint when a concurrent transaction won — comes back as the
   * clashing booking's id instead of an aborted transaction.
   */
  const guarded = async <T>(
    tx: Tx,
    tenantId: string,
    slot: Slot | null,
    ignoreId: string | undefined,
    write: (tx: Tx) => Promise<T>,
  ): Promise<{ ok: T } | { clash: string }> => {
    if (slot !== null) {
      const before = await clashOf(tx, tenantId, slot, ignoreId);
      if (before !== undefined) return { clash: before };
    }
    try {
      return { ok: await tx.transaction(write) }; // nested transaction = savepoint
    } catch (error) {
      if (slot !== null && isPgState(error, "23P01")) {
        const after = await clashOf(tx, tenantId, slot, ignoreId);
        // the winner may have been cancelled again meanwhile: report the constraint anyway
        return { clash: after ?? "unknown" };
      }
      throw error;
    }
  };

  /**
   * Serializes the writers of one room: `FOR NO KEY UPDATE` on the room row conflicts with itself
   * (and with the room delete's `FOR UPDATE`) but not with the `FOR KEY SHARE` that inserting a
   * booking takes. Without it, concurrent inserts of different but overlapping slots can wait on
   * each other's uncommitted rows inside the exclusion constraint and deadlock (40P01). The
   * constraint stays the guard for every writer that does not take this lock. `NOT_FOUND` for a
   * room of another tenant (the constraint is not tenant-aware and would answer `CONFLICT` first).
   */
  const lockRoom = async (tx: Tx, tenantId: string, roomId: string, shown: string) => {
    expectRow(
      await tx
        .select({ id: rooms.id })
        .from(rooms)
        .where(and(eq(rooms.tenantId, tenantId), eq(rooms.id, roomId)))
        .for("no key update"),
      "Room",
      shown,
    );
  };

  const clashError = (id: string) =>
    conflict("The room is already booked", { conflictingBookingId: id });

  return {
    async list(ctx, query) {
      const from = utc(parseInput(IsoDateTimeSchema, query.from));
      const to = utc(parseInput(IsoDateTimeSchema, query.to));
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        const where: SQL[] = [
          eq(bookings.tenantId, tenantId),
          lte(bookings.startsAt, to),
          gt(bookings.endsAt, from),
        ];
        if (query.roomIds !== undefined) {
          const ids = query.roomIds
            .map((id) => asUuid(id))
            .filter((id): id is string => id !== null);
          if (ids.length === 0) return [];
          where.push(inArray(bookings.roomId, ids));
        }
        if (query.statuses !== undefined) {
          if (query.statuses.length === 0) return [];
          where.push(inArray(bookings.status, query.statuses));
        }
        const rows = await tx
          .select()
          .from(bookings)
          .where(and(...where))
          .orderBy(asc(bookings.startsAt), asc(bookings.id));
        return rows.map(toBooking);
      });
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return staffRead(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const row = (
          await tx
            .select()
            .from(bookings)
            .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, uuid)))
        )[0];
        return row === undefined ? null : toBooking(row);
      });
    },
    create(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(BookingInputSchema, input);
        const roomId = requireUuid(data.roomId, "Room");
        await lockRoom(tx, tenantId, roomId, data.roomId);
        const slot: Slot = { ...data, roomId };
        const values = {
          tenantId,
          roomId,
          startsAt: utc(data.startsAt),
          endsAt: utc(data.endsAt),
          bufferBeforeMin: data.bufferBeforeMin,
          bufferAfterMin: data.bufferAfterMin,
          status: data.status,
          title: data.title,
          purpose: data.purpose,
          attendees: data.attendees,
          setupNotes: data.setupNotes,
          holdExpiresAt: data.holdExpiresAt === null ? null : utc(data.holdExpiresAt),
          source: data.source,
          ...refs(data),
          requestedByPersonId:
            data.requestedByPersonId === null
              ? ctx.actor.personId
              : requireUuid(data.requestedByPersonId, "Person"),
        };
        const result = await guarded(tx, tenantId, slot, undefined, async (sp) =>
          expectRow(await sp.insert(bookings).values(values).returning(), ENTITY, "new"),
        );
        if ("clash" in result) throw clashError(result.clash);
        return toBooking(result.ok);
      });
    },
    update(ctx, id, patch) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, ENTITY);
        // room first, then the booking: the same order for every writer of the room
        const target = expectRow(
          await tx
            .select({ roomId: bookings.roomId })
            .from(bookings)
            .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, uuid))),
          ENTITY,
          id,
        );
        await lockRoom(tx, tenantId, target.roomId, target.roomId);
        const current = expectRow(
          await tx
            .select()
            .from(bookings)
            .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, uuid)))
            .for("update"),
          ENTITY,
          id,
        );
        const before = toBooking(current);
        const { roomId: _roomId, source: _source, ...changes } = patch as Record<string, unknown>;
        const data = parseInput(BookingInputSchema, {
          ...before,
          ...Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined)),
          roomId: before.roomId,
          source: before.source,
          status: changes.status ?? (before.status === "approved" ? "approved" : "pending"),
        });
        const status = (changes.status as BookingStatus | undefined) ?? before.status;
        const slot: Slot = { ...data, roomId: current.roomId };
        const values = {
          startsAt: utc(data.startsAt),
          endsAt: utc(data.endsAt),
          bufferBeforeMin: data.bufferBeforeMin,
          bufferAfterMin: data.bufferAfterMin,
          status,
          title: data.title,
          purpose: data.purpose,
          attendees: data.attendees,
          setupNotes: data.setupNotes,
          holdExpiresAt: data.holdExpiresAt === null ? null : utc(data.holdExpiresAt),
          ...refs(data),
          requestedByPersonId:
            data.requestedByPersonId === null
              ? null
              : requireUuid(data.requestedByPersonId, "Person"),
        };
        const result = await guarded(
          tx,
          tenantId,
          (BLOCKING as readonly string[]).includes(status) ? slot : null,
          current.id,
          async (sp) =>
            expectRow(
              await sp
                .update(bookings)
                .set(values)
                .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, current.id)))
                .returning(),
              ENTITY,
              id,
            ),
        );
        if ("clash" in result) throw clashError(result.clash);
        return toBooking(result.ok);
      });
    },
    decide(ctx, id, decision) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, ENTITY);
        const status = parseInput(
          BookingSchema.shape.status.extract(["approved", "rejected"]),
          decision,
        );
        const current = expectRow(
          await tx
            .select({ id: bookings.id, status: bookings.status })
            .from(bookings)
            .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, uuid)))
            .for("update"),
          ENTITY,
          id,
        );
        if (current.status !== "pending") throw conflict("Only pending bookings can be decided");
        const rows = await tx
          .update(bookings)
          .set({
            status,
            decidedByPersonId: ctx.actor.personId,
            decidedAt: sql`now()`,
            holdExpiresAt: null,
          })
          .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, uuid)))
          .returning();
        return toBooking(expectRow(rows, ENTITY, id));
      });
    },
    cancel(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, ENTITY);
        const rows = await tx
          .update(bookings)
          .set({ status: "cancelled" })
          .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, uuid)))
          .returning();
        return toBooking(expectRow(rows, ENTITY, id));
      });
    },
    createSeries(ctx, input, occurrences, options) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(BookingSeriesInputSchema, input);
        const roomId = requireUuid(data.roomId, "Room");
        await lockRoom(tx, tenantId, roomId, data.roomId);
        const slots = occurrences.map((o, index) => {
          const startsAt = parseInput(IsoDateTimeSchema, o.startsAt);
          const endsAt = parseInput(IsoDateTimeSchema, o.endsAt);
          if (Date.parse(endsAt) <= Date.parse(startsAt)) {
            throw validationError([
              { path: ["occurrences", index, "endsAt"], message: "endsAt must be after startsAt" },
            ]);
          }
          return { startsAt, endsAt };
        });
        const requestedBy =
          data.requestedByPersonId === null
            ? ctx.actor.personId
            : requireUuid(data.requestedByPersonId, "Person");
        const teamId = data.teamId === null ? null : requireUuid(data.teamId, "Team");
        const seriesRow = expectRow(
          await tx
            .insert(bookingSeries)
            .values({
              tenantId,
              roomId,
              rrule: data.rrule,
              dtstart: utc(data.dtstart),
              durationMin: data.durationMin,
              title: data.title,
              purpose: data.purpose,
              teamId,
              requestedByPersonId: requestedBy,
            })
            .returning(),
          "BookingSeries",
          "new",
        );
        const created: Booking[] = [];
        const conflicts: { startsAt: string; conflictingBookingId: string }[] = [];
        for (const slot of slots) {
          const result = await guarded(
            tx,
            tenantId,
            {
              roomId,
              ...slot,
              bufferBeforeMin: data.bufferBeforeMin,
              bufferAfterMin: data.bufferAfterMin,
            },
            undefined,
            async (sp) =>
              expectRow(
                await sp
                  .insert(bookings)
                  .values({
                    tenantId,
                    roomId,
                    startsAt: utc(slot.startsAt),
                    endsAt: utc(slot.endsAt),
                    bufferBeforeMin: data.bufferBeforeMin,
                    bufferAfterMin: data.bufferAfterMin,
                    status: data.status,
                    seriesId: seriesRow.id,
                    teamId,
                    title: data.title,
                    purpose: data.purpose,
                    requestedByPersonId: requestedBy,
                    source: "user",
                  })
                  .returning(),
                ENTITY,
                "new",
              ),
          );
          if ("clash" in result) {
            conflicts.push({ startsAt: slot.startsAt, conflictingBookingId: result.clash });
          } else {
            created.push(toBooking(result.ok));
          }
        }
        if (conflicts.length > 0 && !options.skipConflicts) {
          // throwing rolls the whole transaction back: nothing is written
          throw conflict("Some occurrences clash with existing bookings", {
            conflictingBookingId: conflicts[0]!.conflictingBookingId,
            conflicts: conflicts.length,
          });
        }
        return { series: toSeries(seriesRow), created, conflicts };
      });
    },
    async expireHolds(ctx, now) {
      const limit = utc(parseInput(IsoDateTimeSchema, now));
      return base.write(ctx, async (tx, tenantId) => {
        const rows = await tx
          .update(bookings)
          .set({ status: "cancelled" })
          .where(
            and(
              eq(bookings.tenantId, tenantId),
              eq(bookings.status, "pending"),
              lt(bookings.holdExpiresAt, limit),
            ),
          )
          .returning({ id: bookings.id });
        return rows.length;
      });
    },
    listExpiredHolds(ctx, now) {
      const limit = utc(parseInput(IsoDateTimeSchema, now));
      return staffRead<Booking[]>(base, ctx, [], async (tx, tenantId) => {
        const rows = await tx
          .select()
          .from(bookings)
          .where(
            and(
              eq(bookings.tenantId, tenantId),
              eq(bookings.status, "pending"),
              lt(bookings.holdExpiresAt, limit),
            ),
          )
          .orderBy(asc(bookings.startsAt), asc(bookings.id));
        return rows.map(toBooking);
      });
    },
    recordServiceConflict(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const occurrenceId = requireUuid(input.serviceOccurrenceId, "ServiceOccurrence");
        const bookingId = requireUuid(input.bookingId, ENTITY);
        expectRow(
          await tx
            .select({ id: serviceOccurrences.id })
            .from(serviceOccurrences)
            .where(
              and(
                eq(serviceOccurrences.tenantId, tenantId),
                eq(serviceOccurrences.id, occurrenceId),
              ),
            ),
          "ServiceOccurrence",
          input.serviceOccurrenceId,
        );
        expectRow(
          await tx
            .select({ id: bookings.id })
            .from(bookings)
            .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, bookingId))),
          ENTITY,
          input.bookingId,
        );
        const key = and(
          eq(bookingConflicts.tenantId, tenantId),
          eq(bookingConflicts.serviceOccurrenceId, occurrenceId),
          eq(bookingConflicts.bookingId, bookingId),
        );
        const existing = (await tx.select().from(bookingConflicts).where(key).for("update"))[0];
        if (existing !== undefined && existing.resolvedAt === null) {
          return { conflict: toConflict(existing), created: false };
        }
        const row =
          existing === undefined
            ? (
                await tx
                  .insert(bookingConflicts)
                  .values({ tenantId, serviceOccurrenceId: occurrenceId, bookingId })
                  .returning()
              )[0]
            : (
                await tx
                  .update(bookingConflicts)
                  .set({ detectedAt: sql`now()`, resolvedAt: null })
                  .where(key)
                  .returning()
              )[0];
        return {
          conflict: toConflict(expectRow(row === undefined ? [] : [row], "BookingConflict", "new")),
          created: true,
        };
      });
    },
    resolveServiceConflict(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const occurrenceId = asUuid(input.serviceOccurrenceId);
        const bookingId = asUuid(input.bookingId);
        if (occurrenceId === null || bookingId === null) return false;
        const rows = await tx
          .update(bookingConflicts)
          .set({ resolvedAt: sql`now()` })
          .where(
            and(
              eq(bookingConflicts.tenantId, tenantId),
              eq(bookingConflicts.serviceOccurrenceId, occurrenceId),
              eq(bookingConflicts.bookingId, bookingId),
              isNull(bookingConflicts.resolvedAt),
            ),
          )
          .returning({ bookingId: bookingConflicts.bookingId });
        return rows.length > 0;
      });
    },
    listServiceConflicts(ctx): Promise<BookingConflict[]> {
      return staffRead<BookingConflict[]>(base, ctx, [], async (tx, tenantId) => {
        const rows = await tx
          .select()
          .from(bookingConflicts)
          .where(and(eq(bookingConflicts.tenantId, tenantId), isNull(bookingConflicts.resolvedAt)))
          .orderBy(asc(bookingConflicts.detectedAt), asc(bookingConflicts.bookingId));
        return rows.map(toConflict);
      });
    },
  };
}
