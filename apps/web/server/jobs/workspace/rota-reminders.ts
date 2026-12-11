/**
 * Duty reminders (D-67 AC4, SDD §24.4, §26.1): 3 days and 1 day before a duty, hourly, to the
 * assigned person — whether they accepted or the request is still pending (a pending one carries
 * the one-tap accept / decline links again). Declined, swapped and cancelled duties get nothing.
 *
 * Windows, so a late or skipped run still catches up and nothing is sent twice:
 * - `1d`: the duty starts within the next 24 hours;
 * - `3d`: it starts in 24 to 72 hours.
 * A duty that is already inside the 1-day window never gets the 3-day reminder, and a duty
 * assigned in the last 6 hours gets none yet (the request message just went out).
 *
 * Idempotent per duty and lead through `notify()`'s `dedupeKey` `rota-reminders:<assignmentId>:3d|1d`
 * (`jobMarkers`). Quiet hours (22:00–07:00 Budapest) are applied by `notify()`. Registered by
 * appending `rotaRemindersJob` to `WORKSPACE_JOBS` in `registry.ts`.
 */
import type { JobContext, JobResult } from "./runner";
import type { WorkspaceJob } from "./registry";
import { sendDutyReminder, type ReminderLead } from "../../rota-notify";

const QUEUE = "rota-reminders";
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
/** A duty assigned more recently than this has just been announced. */
const MIN_AGE_MS = 6 * HOUR_MS;

/** Which reminder is due for a duty that starts in `untilStartMs`, or `null`. */
export function dueReminder(untilStartMs: number): ReminderLead | null {
  if (untilStartMs <= 0 || untilStartMs > 3 * DAY_MS) return null;
  return untilStartMs <= DAY_MS ? "1d" : "3d";
}

async function runRotaReminders(job: JobContext): Promise<JobResult> {
  const { ctx, repos, now } = job;
  const upcoming = await repos.assignments.list(ctx, {
    from: now.toISOString(),
    to: new Date(now.getTime() + 3 * DAY_MS).toISOString(),
    statuses: ["requested", "accepted"],
  });
  let done = 0;
  let failed = 0;
  for (const assignment of upcoming) {
    const lead = dueReminder(Date.parse(assignment.startsAt) - now.getTime());
    if (lead === null) continue;
    if (now.getTime() - Date.parse(assignment.createdAt) < MIN_AGE_MS) continue;
    try {
      if ((await sendDutyReminder(job, assignment, lead)) > 0) done += 1;
    } catch {
      // One duty's failure never stops the others; the runner logs counts only (no names).
      failed += 1;
    }
  }
  return { done, failed };
}

export const rotaRemindersJob: WorkspaceJob = {
  queue: QUEUE,
  cron: "0 * * * *",
  run: runRotaReminders,
};
