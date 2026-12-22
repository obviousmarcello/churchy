"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  EventReminderOffsetsSchema,
  InvitationResponseSchema,
  isContractError,
  type EventVisibility,
  type InvitationResponse,
} from "@churchy/contracts";
import { getRequestNow } from "@/server/clock";
import { mayEditEvent } from "@/lib/workspace/event-access";
import { notify } from "@/server/notify";
import { moduleOnFor } from "@/server/modules";
import { withPolicy, type PolicyScope } from "@/server/policy";
import { getRequestRepositories } from "@/server/repositories";
import { getRequestContext } from "@/server/session";

/**
 * Invitations, RSVP, reminders and the personal iCal feed of unified events (D-59, SDD §22.2).
 *
 * - Inviting, removing invitees and setting reminders is editing the event: the same capability as
 *   `updateWorkspaceEvent` (`calendarEvent.create` on the event's own visibility and team) plus
 *   `mayEditEvent` (creator, calendar owner/editor, leader). An actor who may not edit gets 404.
 * - Answering is for any workspace member (`directory.open`); the repository only lets the
 *   **actor's own** invitation change, so nobody can answer for someone else.
 * - The feed belongs to the signed-in person (`directory.open`); the link is returned once.
 *
 * Invitation mails carry the start time and a link only (template `event.invitation`).
 */

type Outcome = "ok" | "nothingNew" | "invalid" | "notFound";

/** The policy resource of managing the event: its own visibility and team (as `deleteWorkspaceEvent`). */
async function manageResource(scope: PolicyScope, eventId: string) {
  const { tenantId } = await getRequestContext();
  if (tenantId === undefined || !(await moduleOnFor("ws.calendar"))) return null;
  const repos = await getRequestRepositories();
  const event = await repos.events.get(scope.ctx, eventId);
  if (event === null) return null;
  const calendar = (await repos.events.listCalendars(scope.ctx)).find(
    (c) => c.id === event.calendarId,
  );
  if (!mayEditEvent(scope.actor, event, calendar)) return null;
  return { tenantId, visibility: event.visibility as EventVisibility, teamId: event.teamId };
}

/** A tenant resource for the actions every workspace member may use (`directory.open`). */
async function memberResource() {
  const { tenantId } = await getRequestContext();
  if (tenantId === undefined || !(await moduleOnFor("ws.calendar"))) return null;
  return { tenantId };
}

const revalidate = (eventId: string) => revalidatePath(`/munkater/naptar/${eventId}`);

export const inviteToEvent = withPolicy(
  "calendarEvent.create",
  (scope: PolicyScope, eventId: string, _personIds: string[], _teamIds: string[]) =>
    manageResource(scope, eventId),
  async (scope, eventId: string, personIds: string[], teamIds: string[]): Promise<Outcome> => {
    const repos = await getRequestRepositories();
    let created;
    try {
      created = await repos.events.invite(scope.ctx, eventId, { personIds, teamIds });
    } catch (error) {
      if (isContractError(error, "VALIDATION")) return "invalid";
      if (isContractError(error, "NOT_FOUND")) return "notFound";
      throw error;
    }
    if (created.length === 0) return "nothingNew";
    const event = await repos.events.get(scope.ctx, eventId);
    const myPersonId = scope.ctx.actor.personId;
    if (event !== null) {
      // A failing notification never undoes the invitations; nothing about the event is logged.
      try {
        await notify(
          { ctx: scope.ctx, repos, now: await getRequestNow() },
          {
            kind: "eventInvitation",
            recipients: created
              .filter((i) => i.personId !== myPersonId)
              .map((i) => ({ kind: "person" as const, personId: i.personId })),
            template: "event.invitation",
            params: { startsAt: event.startsAt },
            link: `/munkater/naptar/${event.id}`,
          },
        );
      } catch {
        console.error("[events] An invitation notification could not be sent.");
      }
    }
    revalidate(eventId);
    return "ok";
  },
  { conceal: true },
);

export const removeInvitation = withPolicy(
  "calendarEvent.create",
  (scope: PolicyScope, eventId: string, _personId: string) => manageResource(scope, eventId),
  async (scope, eventId: string, personId: string): Promise<Outcome> => {
    const repos = await getRequestRepositories();
    try {
      await repos.events.uninvite(scope.ctx, eventId, personId);
    } catch (error) {
      if (isContractError(error, "NOT_FOUND")) return "notFound";
      throw error;
    }
    revalidate(eventId);
    return "ok";
  },
  { conceal: true },
);

export const saveEventReminders = withPolicy(
  "calendarEvent.create",
  (scope: PolicyScope, eventId: string, _offsetsMinutes: number[]) =>
    manageResource(scope, eventId),
  async (scope, eventId: string, offsetsMinutes: number[]): Promise<Outcome> => {
    if (!EventReminderOffsetsSchema.safeParse(offsetsMinutes).success) return "invalid";
    const repos = await getRequestRepositories();
    try {
      await repos.events.setReminders(scope.ctx, eventId, offsetsMinutes);
    } catch (error) {
      if (isContractError(error, "NOT_FOUND")) return "notFound";
      throw error;
    }
    revalidate(eventId);
    return "ok";
  },
  { conceal: true },
);

export const respondToInvitation = withPolicy(
  "directory.open",
  (_scope: PolicyScope, _eventId: string, _response: InvitationResponse) => memberResource(),
  async (scope, eventId: string, response: InvitationResponse): Promise<Outcome> => {
    if (!InvitationResponseSchema.safeParse(response).success) return "invalid";
    const repos = await getRequestRepositories();
    try {
      await repos.events.respond(scope.ctx, eventId, response);
    } catch (error) {
      if (isContractError(error, "NOT_FOUND")) return "notFound";
      throw error;
    }
    revalidate(eventId);
    return "ok";
  },
  { conceal: true },
);

// ---------------------------------------------------------------------------------------------
// Personal iCal feed
// ---------------------------------------------------------------------------------------------

export type FeedOutcome =
  { status: "ok"; on: boolean; hideDetails: boolean; link: string | null } | { status: "invalid" };

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  return `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
}

/** `/munkater/ical/<token>.ics`, absolute. */
const feedUrl = async (token: string): Promise<string> =>
  new URL(`/munkater/ical/${token}.ics`, await origin()).href;

/**
 * Turns the feed on, or regenerates its link: the old link stops working at once. The new link is
 * returned here and never again (only its hash is stored).
 */
export const regenerateEventFeed = withPolicy(
  "directory.open",
  (_scope: PolicyScope, _hideDetails: boolean) => memberResource(),
  async (scope, hideDetails: boolean): Promise<FeedOutcome> => {
    const repos = await getRequestRepositories();
    try {
      const { feed, token } = await repos.events.rotateFeed(scope.ctx, { hideDetails });
      return {
        status: "ok",
        on: true,
        hideDetails: feed.hideDetails,
        link: await feedUrl(token),
      };
    } catch (error) {
      if (isContractError(error, "VALIDATION")) return { status: "invalid" };
      throw error;
    }
  },
  { conceal: true },
);

export const updateEventFeed = withPolicy(
  "directory.open",
  (_scope: PolicyScope, _hideDetails: boolean) => memberResource(),
  async (scope, hideDetails: boolean): Promise<FeedOutcome> => {
    const repos = await getRequestRepositories();
    try {
      const feed = await repos.events.updateFeed(scope.ctx, { hideDetails });
      return { status: "ok", on: true, hideDetails: feed.hideDetails, link: null };
    } catch (error) {
      if (isContractError(error, "NOT_FOUND") || isContractError(error, "VALIDATION")) {
        return { status: "invalid" };
      }
      throw error;
    }
  },
  { conceal: true },
);

export const disableEventFeed = withPolicy(
  "directory.open",
  () => memberResource(),
  async (scope): Promise<FeedOutcome> => {
    const repos = await getRequestRepositories();
    try {
      await repos.events.deleteFeed(scope.ctx);
    } catch (error) {
      if (!isContractError(error, "VALIDATION")) throw error;
    }
    return { status: "ok", on: false, hideDetails: false, link: null };
  },
  { conceal: true },
);
