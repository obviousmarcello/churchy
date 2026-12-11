/**
 * DB adapter of module `events` (`EventRepo`, SDD §8.2, §10, §22, D-15/D-57): events and calendars.
 * One table serves public and internal events (ADR-9); anonymous contexts and the public reads
 * only ever see `visibility = 'public'` AND `status = 'published'` — in SQL, not in a filter after
 * the fact. Window queries return non-recurring events overlapping the window and recurring
 * masters whose series may intersect it; expansion is the caller's job.
 *
 * The music module (ADR-20) shares the `events` table; its columns (setlist, areas, templates,
 * themes) are never written here — an upsert keeps them as they are.
 */
import {
  CalendarInputSchema,
  EventInputSchema,
  EventStatusSchema,
  IdSchema,
  IsoDateTimeSchema,
  conflict,
  isAnonymous,
  parseInput,
  type Calendar,
  type Ctx,
  type Event,
  type EventRepo,
  type EventStatus,
  type EventVisibility,
} from "@churchy/contracts";
import { and, asc, eq, gte, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client";
import { calendars, events } from "../schema";
import {
  asUuid,
  expectRow,
  isoInstant,
  isoInstantOrNull,
  requireUuid,
  type DbAdapterBase,
} from "./base";
import { pgErrorOf } from "./errors";
import { dbEventInvites } from "./event-invites";

type EventRow = typeof events.$inferSelect;
type CalendarRow = typeof calendars.$inferSelect;
const EVENT = "Event";
const CALENDAR = "Calendar";

function toEvent(row: EventRow): Event {
  return {
    id: row.id,
    tenantId: row.tenantId,
    calendarId: row.calendarId,
    visibility: row.visibility as EventVisibility, // the pg enum is generated from the contract enum
    slug: row.slug,
    title: row.title,
    body: row.body,
    startsAt: isoInstant(row.startsAt),
    endsAt: isoInstantOrNull(row.endsAt),
    allDay: row.allDay,
    rrule: row.rrule,
    exdates: row.exdates,
    parentEventId: row.parentEventId,
    recurrenceId: isoInstantOrNull(row.recurrenceId),
    locationId: row.locationId,
    groupId: row.groupId,
    teamId: row.teamId,
    category: row.category,
    coverMediaId: row.coverMediaId,
    status: row.status as EventStatus,
    createdBy: row.createdBy,
    externalRef: row.externalRef,
    setlistId: row.setlistId,
    youtubeUrl: row.youtubeUrl,
    isPrivate: row.isPrivate,
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

function toCalendar(row: CalendarRow): Calendar {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    color: row.color,
    kind: row.kind as Calendar["kind"],
    ownerPersonId: row.ownerPersonId,
    teamId: row.teamId,
    defaultVisibility: row.defaultVisibility as EventVisibility,
    editors: row.editors,
  };
}

const optionalUuid = (id: string | null, entity: string): string | null =>
  id === null ? null : requireUuid(id, entity);

const isoOrNull = (value: string | null): string | null =>
  value === null ? null : new Date(value).toISOString();

export function dbEvents(base: DbAdapterBase): EventRepo {
  const publicEvent = and(eq(events.visibility, "public"), eq(events.status, "published")) as SQL;

  /** Tenant filter, plus public + published only for anonymous visitors. */
  const listed = (ctx: Ctx, tenantId: string, ...where: SQL[]) =>
    and(eq(events.tenantId, tenantId), ...(isAnonymous(ctx) ? [publicEvent] : []), ...where);

  /** Recurring masters whose series may intersect the window, or events overlapping it. */
  const inWindow = (window: { from: string; to: string }): SQL => {
    const from = new Date(parseInput(IsoDateTimeSchema, window.from)).toISOString();
    const to = new Date(parseInput(IsoDateTimeSchema, window.to)).toISOString();
    return or(
      and(sql`${events.rrule} is not null`, lte(events.startsAt, to)),
      and(
        isNull(events.rrule),
        lte(events.startsAt, to),
        gte(sql`coalesce(${events.endsAt}, ${events.startsAt})`, from),
      ),
    ) as SQL;
  };

  const select = (tx: Tx, where: SQL | undefined) =>
    tx.select().from(events).where(where).orderBy(asc(events.startsAt), asc(events.id));

  return {
    async listPublic(ctx, window) {
      const overlap = inWindow(window);
      return base.read(ctx, [] as Event[], async (tx, tenantId) =>
        (
          await select(
            tx,
            and(
              eq(events.tenantId, tenantId),
              publicEvent,
              overlap,
              window.category === undefined ? undefined : eq(events.category, window.category),
            ),
          )
        ).map(toEvent),
      );
    },
    getPublicBySlug(ctx, slug) {
      return base.read(ctx, null, async (tx, tenantId) => {
        const rows = await select(
          tx,
          and(eq(events.tenantId, tenantId), eq(events.slug, slug), publicEvent),
        ).limit(1);
        return rows[0] === undefined ? null : toEvent(rows[0]);
      });
    },
    async list(ctx, window) {
      const overlap = inWindow(window);
      const calendarIds =
        window.calendarIds === undefined
          ? undefined
          : parseInput(IdSchema.array(), window.calendarIds)
              .map(asUuid)
              .filter((id): id is string => id !== null);
      return base.read(ctx, [] as Event[], async (tx, tenantId) => {
        if (calendarIds?.length === 0) return [];
        return (
          await select(
            tx,
            listed(
              ctx,
              tenantId,
              overlap,
              ...(calendarIds === undefined ? [] : [inArray(events.calendarId, calendarIds)]),
            ),
          )
        ).map(toEvent);
      });
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return base.read(ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const rows = await select(tx, listed(ctx, tenantId, eq(events.id, uuid))).limit(1);
        return rows[0] === undefined ? null : toEvent(rows[0]);
      });
    },
    upsert(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(EventInputSchema, input);
        const values = {
          ...data,
          calendarId: requireUuid(data.calendarId, CALENDAR),
          startsAt: new Date(data.startsAt).toISOString(),
          endsAt: isoOrNull(data.endsAt),
          recurrenceId: isoOrNull(data.recurrenceId),
          parentEventId: optionalUuid(data.parentEventId, EVENT),
          locationId: optionalUuid(data.locationId, "Location"),
          groupId: optionalUuid(data.groupId, "Group"),
          teamId: optionalUuid(data.teamId, "Team"),
          coverMediaId: optionalUuid(data.coverMediaId, "Media"),
        };
        if (id === undefined) {
          // status keeps its default (draft); the music columns keep theirs
          const rows = await tx
            .insert(events)
            .values({ ...values, tenantId, createdBy: asUuid(ctx.actor.userId) })
            .returning();
          return toEvent(expectRow(rows, EVENT, "new"));
        }
        const rows = await tx
          .update(events)
          .set({ ...values, updatedAt: sql`now()` }) // status, creator, setlist, … unchanged
          .where(and(eq(events.tenantId, tenantId), eq(events.id, requireUuid(id, EVENT))))
          .returning();
        return toEvent(expectRow(rows, EVENT, id));
      });
    },
    setStatus(ctx, id, status) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, EVENT);
        const rows = await tx
          .update(events)
          .set({ status: parseInput(EventStatusSchema, status), updatedAt: sql`now()` })
          .where(and(eq(events.tenantId, tenantId), eq(events.id, uuid)))
          .returning({ id: events.id });
        expectRow(rows, EVENT, id);
      });
    },
    delete(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        // Single-occurrence overrides (`parent_event_id`) go with their series: the FK cascades.
        const rows = await tx
          .delete(events)
          .where(and(eq(events.tenantId, tenantId), eq(events.id, requireUuid(id, EVENT))))
          .returning({ id: events.id });
        expectRow(rows, EVENT, id);
      });
    },

    listCalendars(ctx) {
      if (isAnonymous(ctx)) return base.read(ctx, [] as Calendar[], async () => []);
      return base.read(ctx, [] as Calendar[], async (tx, tenantId) =>
        (
          await tx
            .select()
            .from(calendars)
            .where(eq(calendars.tenantId, tenantId))
            .orderBy(asc(calendars.name), asc(calendars.id))
        ).map(toCalendar),
      );
    },
    upsertCalendar(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(CalendarInputSchema, input);
        const values = {
          ...data,
          ownerPersonId: optionalUuid(data.ownerPersonId, "Person"),
          teamId: optionalUuid(data.teamId, "Team"),
        };
        if (id === undefined) {
          const rows = await tx
            .insert(calendars)
            .values({ ...values, tenantId })
            .returning();
          return toCalendar(expectRow(rows, CALENDAR, "new"));
        }
        const rows = await tx
          .update(calendars)
          .set(values) // `is_music` (the music module's calendar flag) stays as it is
          .where(and(eq(calendars.tenantId, tenantId), eq(calendars.id, requireUuid(id, CALENDAR))))
          .returning();
        return toCalendar(expectRow(rows, CALENDAR, id));
      });
    },
    deleteCalendar(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        let rows: { id: string }[];
        try {
          rows = await tx
            .delete(calendars)
            .where(
              and(eq(calendars.tenantId, tenantId), eq(calendars.id, requireUuid(id, CALENDAR))),
            )
            .returning({ id: calendars.id });
        } catch (error) {
          if (pgErrorOf(error)?.code === "23503") {
            throw conflict("The calendar still contains events");
          }
          throw error;
        }
        expectRow(rows, CALENDAR, id);
      });
    },

    // Invitations, RSVP, reminders and personal feeds (D-59).
    ...dbEventInvites(base),
  };
}
