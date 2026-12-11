/**
 * The personal iCal feed of unified events (D-59 AC3, SDD §22.2): `/munkater/ical/<token>.ics`.
 *
 * Calendar apps have no session, so the secret token is the only credential. What the feed lists is
 * decided exactly like the calendar the person sees in the app: `eventVisibleTo()` (which asks
 * `can()`) with the actor the person's own session would have (`tenantMemberActors`), plus the
 * events they are invited to. Drafts, other people's private events and the private events of the
 * music calendar (`isPrivate`) are never in it. A person who is no longer an active member, or a
 * church that switched `ws.calendar` off, gets no feed at all (404). With *Részletek elrejtése*
 * only busy blocks are exported: no title, description, place or link.
 */
import { systemCtx, type Event, type EventFeed, type Repositories } from "@churchy/contracts";
import { buildICalendar, richTextPlain, type IcsEvent } from "@churchy/events";
import { addDays, todayInBudapest } from "@churchy/hu";
import { invitedEventIds } from "@/lib/events/invitations";
import { eventUid, locationLine } from "@/lib/events/public-event";
import { eventVisibleTo } from "@/lib/workspace/event-access";
import { workspaceModuleOn } from "@/server/jobs/workspace/module-gate";
import { tenantMemberActors } from "@/server/session";

/** Days back and ahead the feed covers (within the 400-day expansion limit, SDD §10). */
export const FEED_PAST_DAYS = 30;
export const FEED_FUTURE_DAYS = 365;

export type FeedLabels = { calendarName: string; busy: string };

/** The `.ics` text of the feed, or `null` when the person has nothing to see (404). */
export async function buildEventFeed(input: {
  repos: Repositories;
  tenantId: string;
  feed: EventFeed;
  origin: string;
  now: Date;
  labels: FeedLabels;
}): Promise<string | null> {
  const { repos, tenantId, feed, origin, now, labels } = input;
  const ctx = systemCtx(tenantId);
  if (!(await workspaceModuleOn({ ctx, repos }, "ws.calendar", false))) return null;
  const [member] = await tenantMemberActors(repos, ctx, { personId: feed.personId });
  if (member === undefined) return null;

  const today = todayInBudapest(now);
  const window = {
    from: `${addDays(today, -FEED_PAST_DAYS)}T00:00:00Z`,
    to: `${addDays(today, FEED_FUTURE_DAYS)}T23:59:59Z`,
  };
  const [events, calendars, invitations, locations] = await Promise.all([
    repos.events.list(ctx, window),
    repos.events.listCalendars(ctx),
    repos.events.listInvitations(ctx, { personId: feed.personId }),
    feed.hideDetails ? Promise.resolve([]) : repos.locations.list(ctx),
  ]);
  const calendarById = new Map(calendars.map((c) => [c.id, c]));
  const invited = invitedEventIds(invitations);
  const declined = new Set(invitations.filter((i) => i.response === "no").map((i) => i.eventId));

  const visible: Event[] = events.filter((e) => {
    const seriesId = e.parentEventId ?? e.id;
    if (declined.has(seriesId)) return false;
    if (e.isPrivate && e.createdBy !== member.userId) return false;
    return (
      eventVisibleTo(member.actor, e, calendarById.get(e.calendarId)) || invited.has(seriesId)
    );
  });

  const locationById = new Map(locations.map((l) => [l.id, l]));
  const icsEvents: IcsEvent[] = visible.map((event) => {
    const base = {
      uid: eventUid(event),
      updatedAt: event.updatedAt,
      createdAt: event.createdAt,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      allDay: event.allDay,
      rrule: event.rrule,
      exdates: event.exdates,
      replacedStarts: visible
        .filter((m) => m.parentEventId === event.id && m.recurrenceId !== null)
        .map((m) => m.recurrenceId as string),
      status: event.status === "cancelled" ? ("CANCELLED" as const) : ("CONFIRMED" as const),
    };
    if (feed.hideDetails) return { ...base, summary: labels.busy };
    const body = event.body === null ? "" : richTextPlain(event.body);
    const location = event.locationId === null ? undefined : locationById.get(event.locationId);
    return {
      ...base,
      summary: event.title,
      description: body === "" ? null : body,
      location: locationLine(location),
      geo: location?.geo ?? null,
      url: new URL(`/munkater/naptar/${event.parentEventId ?? event.id}`, origin).href,
      categories: event.category ? [event.category] : [],
    };
  });

  return buildICalendar({ name: labels.calendarName, events: icsEvents });
}
