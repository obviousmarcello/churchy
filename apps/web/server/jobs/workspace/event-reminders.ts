/**
 * Event reminders (D-59 AC2, SDD §22.2). Every 15 minutes, each invitee of an upcoming event who
 * did not decline gets a reminder at every offset the organiser configured for the event
 * (`event_reminders`, minutes before the start) — in-app, push and email as the person set them
 * (`eventReminder`, template `event.reminder`: start time and link only).
 *
 * Recurring events are expanded (packages/events) and reminded per occurrence. The job is
 * stateless apart from its idempotency markers, so a changed event reschedules itself: the marker
 * key carries the occurrence start, a moved occurrence is a new key and is reminded at its new
 * time. A reminder is sent once `start − offset` has passed, but only within `LATE_GRACE_MINUTES`
 * after it (two runs), so a person invited after the due time, or a job that was down for a day,
 * does not get a stale "1 week before" message.
 *
 * Dedupe: `event-reminders:<series or event id>:<occurrence start>:<person id>:<offset>`.
 */
import type { Event, EventInvitation } from "@churchy/contracts";
import { expandEvents } from "@churchy/events";
import { notify } from "../../notify";
import { workspaceModuleOn } from "./module-gate";
import type { WorkspaceJob } from "./registry";
import type { JobContext, JobResult } from "./runner";

const QUEUE = "event-reminders";
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Longest configurable offset (contract `EVENT_REMINDER_MAX_MINUTES`) plus a day of slack. */
const LOOKAHEAD_MS = 31 * DAY_MS;
/** A reminder is still sent this long after its due time (two runs of the 15-minute schedule). */
export const LATE_GRACE_MINUTES = 30;

/** The reminders that fall due at `nowMs` for one occurrence (pure; unit-tested). */
export function dueOffsets(
  startMs: number,
  offsetsMinutes: readonly number[],
  nowMs: number,
  graceMinutes: number = LATE_GRACE_MINUTES,
): number[] {
  if (startMs <= nowMs) return [];
  return offsetsMinutes.filter((offset) => {
    const due = startMs - offset * MINUTE_MS;
    return due <= nowMs && nowMs - due < graceMinutes * MINUTE_MS;
  });
}

async function runEventReminders(job: JobContext): Promise<JobResult> {
  const { ctx, repos, now } = job;
  if (!(await workspaceModuleOn(job, "ws.calendar", true))) return { done: 0 };
  const nowMs = now.getTime();
  const window = { from: now.toISOString(), to: new Date(nowMs + LOOKAHEAD_MS).toISOString() };

  const events: Event[] = (await repos.events.list(ctx, window)).filter(
    (e) => e.status !== "cancelled",
  );
  if (events.length === 0) return { done: 0 };

  const masterIds = [...new Set(events.map((e) => e.parentEventId ?? e.id))];
  const invitations = await repos.events.listInvitations(ctx, { eventIds: masterIds });
  const invitedBy = new Map<string, EventInvitation[]>();
  for (const invitation of invitations) {
    if (invitation.response === "no") continue;
    const list = invitedBy.get(invitation.eventId) ?? [];
    list.push(invitation);
    invitedBy.set(invitation.eventId, list);
  }

  const offsetsOf = new Map<string, number[]>();
  let done = 0;
  let failed = 0;
  for (const occurrence of expandEvents(events, window)) {
    const seriesId = occurrence.seriesId ?? occurrence.event.id;
    const invitees = invitedBy.get(seriesId);
    if (invitees === undefined || invitees.length === 0) continue;

    let offsets = offsetsOf.get(seriesId);
    if (offsets === undefined) {
      offsets = await repos.events.listReminders(ctx, seriesId);
      offsetsOf.set(seriesId, offsets);
    }
    for (const offset of dueOffsets(occurrence.startMs, offsets, nowMs)) {
      for (const invitee of invitees) {
        try {
          const result = await notify(
            { ctx, repos, now },
            {
              kind: "eventReminder",
              recipients: [{ kind: "person", personId: invitee.personId }],
              template: "event.reminder",
              params: { startsAt: occurrence.start },
              link: `/munkater/naptar/${seriesId}`,
              dedupeKey: `${QUEUE}:${seriesId}:${occurrence.start}:${invitee.personId}:${offset}`,
            },
          );
          done += result.sent;
        } catch {
          // One person's failure never stops the others; the runner logs counts only.
          failed += 1;
        }
      }
    }
  }
  return { done, failed };
}

export const eventRemindersJob: WorkspaceJob = {
  queue: QUEUE,
  cron: "*/15 * * * *",
  run: runEventReminders,
};
