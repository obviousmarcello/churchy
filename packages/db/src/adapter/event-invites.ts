/**
 * DB adapter of the invitation, reminder and personal-feed methods of `EventRepo` (D-59, SDD
 * §22.2). Merged into `dbEvents`. Tenant isolation is RLS (`tenant_isolation`) plus the
 * tenant-consistent foreign keys; who may invite or see is decided by `can()` above this layer.
 * The feed token is 32 random bytes; only its SHA-256 is stored, so the link is shown once.
 */
import { createHash, randomBytes } from "node:crypto";
import {
  ContractError,
  EVENT_FEED_TOKEN_PATTERN,
  EventInviteInputSchema,
  EventReminderOffsetsSchema,
  InvitationResponseSchema,
  isAnonymous,
  notFound,
  parseInput,
  type EventFeed,
  type EventInvitation,
  type EventRepo,
  type InvitationResponse,
} from "@churchy/contracts";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  eventFeeds,
  eventInvitations,
  eventReminders,
  events,
  people,
  teamMembers,
  teams,
} from "../schema";
import {
  asUuid,
  expectRow,
  isoInstant,
  isoInstantOrNull,
  requireUuid,
  type DbAdapterBase,
} from "./base";

export type EventInviteMethods = Pick<
  EventRepo,
  | "invite"
  | "uninvite"
  | "listInvitations"
  | "respond"
  | "listReminders"
  | "setReminders"
  | "getFeed"
  | "rotateFeed"
  | "updateFeed"
  | "deleteFeed"
  | "findFeedByToken"
>;

type InvitationRow = typeof eventInvitations.$inferSelect;
type FeedRow = typeof eventFeeds.$inferSelect;

const toInvitation = (row: InvitationRow): EventInvitation => ({
  tenantId: row.tenantId,
  eventId: row.eventId,
  personId: row.personId,
  teamId: row.teamId,
  response: row.response as InvitationResponse, // guarded by event_invitations_response_check
  respondedAt: isoInstantOrNull(row.respondedAt),
  invitedByPersonId: row.invitedByPersonId,
  createdAt: isoInstant(row.createdAt),
});

const toFeed = (row: FeedRow): EventFeed => ({
  tenantId: row.tenantId,
  personId: row.personId,
  hideDetails: row.hideDetails,
  createdAt: isoInstant(row.createdAt),
  rotatedAt: isoInstantOrNull(row.rotatedAt),
});

const sha256Hex = (value: string): string =>
  createHash("sha256").update(value, "utf8").digest("hex");

export function dbEventInvites(base: DbAdapterBase): EventInviteMethods {
  const actorPerson = (ctx: Parameters<EventRepo["getFeed"]>[0]): string => {
    const personId = asUuid(ctx.actor.personId);
    if (personId === null) {
      throw new ContractError("VALIDATION", "This operation needs a person record");
    }
    return personId;
  };

  return {
    invite(ctx, eventId, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(EventInviteInputSchema, input);
        const eventUuid = requireUuid(eventId, "Event");
        const event = await tx
          .select({ id: events.id })
          .from(events)
          .where(and(eq(events.tenantId, tenantId), eq(events.id, eventUuid)))
          .limit(1);
        expectRow(event, "Event", eventId);

        const personIds = data.personIds.map((id) => requireUuid(id, "Person"));
        const teamIds = data.teamIds.map((id) => requireUuid(id, "Team"));
        if (personIds.length > 0) {
          const found = await tx
            .select({ id: people.id })
            .from(people)
            .where(and(eq(people.tenantId, tenantId), inArray(people.id, personIds)));
          if (found.length !== new Set(personIds).size) throw notFound("Person");
        }
        const viaTeam = new Map<string, string>();
        if (teamIds.length > 0) {
          const foundTeams = await tx
            .select({ id: teams.id })
            .from(teams)
            .where(and(eq(teams.tenantId, tenantId), inArray(teams.id, teamIds)));
          if (foundTeams.length !== new Set(teamIds).size) throw notFound("Team");
          const members = await tx
            .select({ teamId: teamMembers.teamId, personId: teamMembers.personId })
            .from(teamMembers)
            .where(and(eq(teamMembers.tenantId, tenantId), inArray(teamMembers.teamId, teamIds)))
            .orderBy(asc(teamMembers.teamId), asc(teamMembers.personId));
          for (const m of members) if (!viaTeam.has(m.personId)) viaTeam.set(m.personId, m.teamId);
        }
        const targets = new Map<string, string | null>();
        for (const id of personIds) targets.set(id, null);
        for (const [id, teamId] of viaTeam) if (!targets.has(id)) targets.set(id, teamId);
        if (targets.size === 0) return [];

        const rows = await tx
          .insert(eventInvitations)
          .values(
            [...targets].map(([personId, teamId]) => ({
              tenantId,
              eventId: eventUuid,
              personId,
              teamId,
              invitedByPersonId: asUuid(ctx.actor.personId),
            })),
          )
          .onConflictDoNothing()
          .returning();
        return rows.map(toInvitation);
      });
    },
    uninvite(ctx, eventId, personId) {
      return base.write(ctx, async (tx, tenantId) => {
        const rows = await tx
          .delete(eventInvitations)
          .where(
            and(
              eq(eventInvitations.tenantId, tenantId),
              eq(eventInvitations.eventId, requireUuid(eventId, "Event")),
              eq(eventInvitations.personId, requireUuid(personId, "Person")),
            ),
          )
          .returning({ personId: eventInvitations.personId });
        expectRow(rows, "EventInvitation", personId);
      });
    },
    async listInvitations(ctx, filter) {
      if (
        filter.eventId === undefined &&
        filter.eventIds === undefined &&
        filter.personId === undefined
      ) {
        throw new ContractError("VALIDATION", "Filter the invitations by event or person");
      }
      if (isAnonymous(ctx)) return [];
      return base.read(ctx, [] as EventInvitation[], async (tx, tenantId) => {
        const eventIds = filter.eventIds
          ?.map((id) => asUuid(id))
          .filter((id): id is string => id !== null);
        if (eventIds?.length === 0) return [];
        const eventUuid = filter.eventId === undefined ? undefined : asUuid(filter.eventId);
        const personUuid = filter.personId === undefined ? undefined : asUuid(filter.personId);
        if (eventUuid === null || personUuid === null) return [];
        const rows = await tx
          .select()
          .from(eventInvitations)
          .where(
            and(
              eq(eventInvitations.tenantId, tenantId),
              eventUuid === undefined ? undefined : eq(eventInvitations.eventId, eventUuid),
              eventIds === undefined ? undefined : inArray(eventInvitations.eventId, eventIds),
              personUuid === undefined ? undefined : eq(eventInvitations.personId, personUuid),
            ),
          )
          .orderBy(asc(eventInvitations.createdAt), asc(eventInvitations.personId));
        return rows.map(toInvitation);
      });
    },
    respond(ctx, eventId, response) {
      return base.write(ctx, async (tx, tenantId) => {
        const answer = parseInput(InvitationResponseSchema, response);
        const personId = asUuid(ctx.actor.personId);
        if (personId === null) throw notFound("EventInvitation");
        const rows = await tx
          .update(eventInvitations)
          .set({ response: answer, respondedAt: answer === "pending" ? null : sql`now()` })
          .where(
            and(
              eq(eventInvitations.tenantId, tenantId),
              eq(eventInvitations.eventId, requireUuid(eventId, "Event")),
              eq(eventInvitations.personId, personId),
            ),
          )
          .returning();
        return toInvitation(expectRow(rows, "EventInvitation", eventId));
      });
    },
    listReminders(ctx, eventId) {
      const uuid = asUuid(eventId);
      if (isAnonymous(ctx) || uuid === null) return Promise.resolve([]);
      return base.read(ctx, [] as number[], async (tx, tenantId) =>
        (
          await tx
            .select({ offset: eventReminders.offsetMinutes })
            .from(eventReminders)
            .where(and(eq(eventReminders.tenantId, tenantId), eq(eventReminders.eventId, uuid)))
            .orderBy(sql`${eventReminders.offsetMinutes} desc`)
        ).map((r) => r.offset),
      );
    },
    setReminders(ctx, eventId, offsetsMinutes) {
      return base.write(ctx, async (tx, tenantId) => {
        const offsets = [...new Set(parseInput(EventReminderOffsetsSchema, offsetsMinutes))].sort(
          (a, b) => b - a,
        );
        const uuid = requireUuid(eventId, "Event");
        const event = await tx
          .select({ id: events.id })
          .from(events)
          .where(and(eq(events.tenantId, tenantId), eq(events.id, uuid)))
          .limit(1);
        expectRow(event, "Event", eventId);
        await tx
          .delete(eventReminders)
          .where(and(eq(eventReminders.tenantId, tenantId), eq(eventReminders.eventId, uuid)));
        if (offsets.length > 0) {
          await tx
            .insert(eventReminders)
            .values(offsets.map((offsetMinutes) => ({ tenantId, eventId: uuid, offsetMinutes })));
        }
        return offsets;
      });
    },

    getFeed(ctx) {
      const personId = asUuid(ctx.actor.personId);
      if (isAnonymous(ctx) || personId === null) return Promise.resolve(null);
      return base.read(ctx, null, async (tx, tenantId) => {
        const rows = await tx
          .select()
          .from(eventFeeds)
          .where(and(eq(eventFeeds.tenantId, tenantId), eq(eventFeeds.personId, personId)))
          .limit(1);
        return rows[0] === undefined ? null : toFeed(rows[0]);
      });
    },
    rotateFeed(ctx, options) {
      return base.write(ctx, async (tx, tenantId) => {
        const personId = actorPerson(ctx);
        const token = randomBytes(32).toString("hex");
        const rows = await tx
          .insert(eventFeeds)
          .values({
            tenantId,
            personId,
            tokenHash: sha256Hex(token),
            hideDetails: options?.hideDetails ?? false,
          })
          .onConflictDoUpdate({
            target: [eventFeeds.tenantId, eventFeeds.personId],
            set: {
              tokenHash: sha256Hex(token),
              rotatedAt: sql`now()`,
              ...(options?.hideDetails === undefined ? {} : { hideDetails: options.hideDetails }),
            },
          })
          .returning();
        return { feed: toFeed(expectRow(rows, "EventFeed", personId)), token };
      });
    },
    updateFeed(ctx, options) {
      return base.write(ctx, async (tx, tenantId) => {
        const personId = actorPerson(ctx);
        const rows = await tx
          .update(eventFeeds)
          .set({ hideDetails: options.hideDetails })
          .where(and(eq(eventFeeds.tenantId, tenantId), eq(eventFeeds.personId, personId)))
          .returning();
        return toFeed(expectRow(rows, "EventFeed", personId));
      });
    },
    deleteFeed(ctx) {
      return base.write(ctx, async (tx, tenantId) => {
        const personId = actorPerson(ctx);
        await tx
          .delete(eventFeeds)
          .where(and(eq(eventFeeds.tenantId, tenantId), eq(eventFeeds.personId, personId)));
      });
    },
    findFeedByToken(ctx, token) {
      if (isAnonymous(ctx) || !EVENT_FEED_TOKEN_PATTERN.test(token)) return Promise.resolve(null);
      return base.read(ctx, null, async (tx, tenantId) => {
        const rows = await tx
          .select()
          .from(eventFeeds)
          .where(and(eq(eventFeeds.tenantId, tenantId), eq(eventFeeds.tokenHash, sha256Hex(token))))
          .limit(1);
        return rows[0] === undefined ? null : toFeed(rows[0]);
      });
    },
  };
}
