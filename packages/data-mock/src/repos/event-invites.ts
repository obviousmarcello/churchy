/**
 * Mock repository: invitations, RSVP, reminder offsets and personal iCal feeds of unified events
 * (D-59, SDD §22.2). Merged into `mockEvents` (the methods belong to `EventRepo`).
 */
import type {
  Ctx,
  EventFeed,
  EventInvitation,
  EventRepo,
  InvitationResponse,
} from "@churchy/contracts";
import {
  ContractError,
  EVENT_FEED_TOKEN_PATTERN,
  EventInviteInputSchema,
  EventReminderOffsetsSchema,
  InvitationResponseSchema,
  notFound,
  parseInput,
} from "@churchy/contracts";
import { own, removeWhere, staffTenant, writeTenant, type RepoDeps } from "./helpers";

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

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return hex(new Uint8Array(digest));
}

/** 32 random bytes as 64 hex digits. */
const newToken = (): string => hex(crypto.getRandomValues(new Uint8Array(32)));

export function mockEventInvites({ store }: RepoDeps): EventInviteMethods {
  const d = () => store.data;
  const byPerson = (a: EventInvitation, b: EventInvitation) =>
    Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.personId.localeCompare(b.personId);
  const actorPerson = (ctx: Ctx): string => {
    const personId = ctx.actor.personId;
    if (personId === null) {
      throw new ContractError("VALIDATION", "This operation needs a person record");
    }
    return personId;
  };
  const publicFeed = ({
    tokenHash: _hash,
    ...feed
  }: EventFeed & { tokenHash: string }): EventFeed => feed;

  return {
    async invite(ctx, eventId, input) {
      const tenantId = writeTenant(ctx);
      const event = own(d().events, tenantId, eventId, "Event");
      const data = parseInput(EventInviteInputSchema, input);
      const viaTeam = new Map<string, string>();
      for (const teamId of data.teamIds) {
        own(d().teams, tenantId, teamId, "Team");
        for (const m of d().teamMembers) {
          if (m.tenantId === tenantId && m.teamId === teamId && !viaTeam.has(m.personId)) {
            viaTeam.set(m.personId, teamId);
          }
        }
      }
      const targets = new Map<string, string | null>();
      for (const personId of data.personIds) {
        own(d().people, tenantId, personId, "Person");
        targets.set(personId, null);
      }
      for (const [personId, teamId] of viaTeam) {
        if (!targets.has(personId)) targets.set(personId, teamId);
      }
      const created: EventInvitation[] = [];
      for (const [personId, teamId] of targets) {
        const exists = d().eventInvitations.some(
          (i) => i.tenantId === tenantId && i.eventId === event.id && i.personId === personId,
        );
        if (exists) continue;
        const row: EventInvitation = {
          tenantId,
          eventId: event.id,
          personId,
          teamId,
          response: "pending",
          respondedAt: null,
          invitedByPersonId: ctx.actor.personId,
          createdAt: store.nowIso(),
        };
        d().eventInvitations.push(row);
        created.push(row);
      }
      return created;
    },
    async uninvite(ctx, eventId, personId) {
      const tenantId = writeTenant(ctx);
      const removed = removeWhere(
        d().eventInvitations,
        (i) => i.tenantId === tenantId && i.eventId === eventId && i.personId === personId,
      );
      if (removed === 0) throw notFound("EventInvitation");
    },
    async listInvitations(ctx, filter) {
      const tenantId = staffTenant(ctx);
      if (
        filter.eventId === undefined &&
        filter.eventIds === undefined &&
        filter.personId === undefined
      ) {
        throw new ContractError("VALIDATION", "Filter the invitations by event or person");
      }
      if (tenantId === null) return [];
      return d()
        .eventInvitations.filter(
          (i) =>
            i.tenantId === tenantId &&
            (filter.eventId === undefined || i.eventId === filter.eventId) &&
            (filter.eventIds === undefined || filter.eventIds.includes(i.eventId)) &&
            (filter.personId === undefined || i.personId === filter.personId),
        )
        .sort(byPerson);
    },
    async respond(ctx, eventId, response: InvitationResponse) {
      const tenantId = writeTenant(ctx);
      const answer = parseInput(InvitationResponseSchema, response);
      const personId = ctx.actor.personId;
      const row = d().eventInvitations.find(
        (i) => i.tenantId === tenantId && i.eventId === eventId && i.personId === personId,
      );
      if (row === undefined) throw notFound("EventInvitation");
      row.response = answer;
      row.respondedAt = answer === "pending" ? null : store.nowIso();
      return { ...row };
    },
    async listReminders(ctx, eventId) {
      const tenantId = staffTenant(ctx);
      return d()
        .eventReminders.filter((r) => r.tenantId === tenantId && r.eventId === eventId)
        .map((r) => r.offsetMinutes)
        .sort((a, b) => b - a);
    },
    async setReminders(ctx, eventId, offsetsMinutes) {
      const tenantId = writeTenant(ctx);
      const event = own(d().events, tenantId, eventId, "Event");
      const offsets = [...new Set(parseInput(EventReminderOffsetsSchema, offsetsMinutes))].sort(
        (a, b) => b - a,
      );
      removeWhere(d().eventReminders, (r) => r.tenantId === tenantId && r.eventId === event.id);
      for (const offsetMinutes of offsets) {
        d().eventReminders.push({ tenantId, eventId: event.id, offsetMinutes });
      }
      return offsets;
    },

    async getFeed(ctx) {
      const tenantId = staffTenant(ctx);
      const personId = ctx.actor.personId;
      const row = d().eventFeeds.find((f) => f.tenantId === tenantId && f.personId === personId);
      return row === undefined || personId === null ? null : publicFeed(row);
    },
    async rotateFeed(ctx, options) {
      const tenantId = writeTenant(ctx);
      const personId = actorPerson(ctx);
      own(d().people, tenantId, personId, "Person");
      const token = newToken();
      const tokenHash = await sha256Hex(token);
      const now = store.nowIso();
      const existing = d().eventFeeds.find(
        (f) => f.tenantId === tenantId && f.personId === personId,
      );
      if (existing === undefined) {
        const row = {
          tenantId,
          personId,
          hideDetails: options?.hideDetails ?? false,
          createdAt: now,
          rotatedAt: null,
          tokenHash,
        };
        d().eventFeeds.push(row);
        return { feed: publicFeed(row), token };
      }
      existing.tokenHash = tokenHash;
      existing.rotatedAt = now;
      if (options?.hideDetails !== undefined) existing.hideDetails = options.hideDetails;
      return { feed: publicFeed(existing), token };
    },
    async updateFeed(ctx, options) {
      const tenantId = writeTenant(ctx);
      const personId = actorPerson(ctx);
      const row = d().eventFeeds.find((f) => f.tenantId === tenantId && f.personId === personId);
      if (row === undefined) throw notFound("EventFeed");
      row.hideDetails = options.hideDetails;
      return publicFeed(row);
    },
    async deleteFeed(ctx) {
      const tenantId = writeTenant(ctx);
      const personId = actorPerson(ctx);
      removeWhere(d().eventFeeds, (f) => f.tenantId === tenantId && f.personId === personId);
    },
    async findFeedByToken(ctx, token) {
      const tenantId = staffTenant(ctx);
      if (tenantId === null || !EVENT_FEED_TOKEN_PATTERN.test(token)) return null;
      const hash = await sha256Hex(token);
      const row = d().eventFeeds.find((f) => f.tenantId === tenantId && f.tokenHash === hash);
      return row === undefined ? null : publicFeed(row);
    },
  };
}
