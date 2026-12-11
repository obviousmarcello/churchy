/**
 * Messages of the duty rota (D-67, SDD §24.4, §26.1), sent through `notify()` for BOTH adapters —
 * the mock adapter no longer outboxes them itself:
 *
 * - request: the assigned person, with one-tap *Elfogadom* / *Nem tudok részt venni* links;
 * - reminder 3 days and 1 day before (job `rota-reminders`), the links while the duty is pending;
 * - decline: the team's leaders (the reason stays in the app, never in a message);
 * - swap: the team's leaders, the named substitute or the team; the person who was replaced.
 *
 * One-tap links are signed with `ROTA_LINK_SECRET` (`lib/worship/one-tap-token.ts`); without a
 * usable secret the message goes out without links and keeps its app link (fail closed). Params
 * are short scalars: the time and ids, never names or reasons (D-54 AC4). A failing notification
 * never undoes the change that caused it. Runs in the web app and in the worker, so it must not
 * import request-scoped code (`rota-notify-request.ts` adds the request clock for server actions).
 */
import type { Assignment, Ctx, OutboxParams, Repositories } from "@churchy/contracts";
import { oneTapPath, oneTapSecret, signOneTapToken } from "@/lib/worship/one-tap-token";
import { notify } from "@/server/notify";

export type RotaNotifyJob = { ctx: Ctx; repos: Repositories; now: Date };
export type ReminderLead = "3d" | "1d";

/** App path of a duty (opens its month in the rota). */
export const dutyLink = (id: string): string => `/munkater/beosztas/${id}`;

/** Time and answer links of a duty; the links only while the duty awaits an answer. */
function dutyParams(a: Assignment, now: Date, withLinks: boolean): OutboxParams {
  const params: OutboxParams = { assignmentId: a.id, startsAt: a.startsAt };
  const secret = withLinks && a.status === "requested" ? oneTapSecret() : null;
  if (secret !== null) {
    const base = { secret, now, tenantId: a.tenantId, assignmentId: a.id };
    params["acceptLink"] = oneTapPath(signOneTapToken({ ...base, action: "accept" }));
    params["declineLink"] = oneTapPath(signOneTapToken({ ...base, action: "decline" }));
  }
  return params;
}

/** Runs a notification; a failure is swallowed (counts only, no content) so the change stands. */
async function safely(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch {
    // The change was made; the person still sees the duty in the app.
  }
}

/** Team leaders (`team_members.isLeader`) as recipients, without `exceptPersonId`. */
async function leaderRecipients(job: RotaNotifyJob, teamId: string, exceptPersonId?: string) {
  const members = await job.repos.teams.listMembers(job.ctx, { teamId });
  return members
    .filter((m) => m.isLeader && m.personId !== exceptPersonId)
    .map((m) => ({ kind: "person" as const, personId: m.personId }));
}

/** New duties: each assigned person is asked, with the one-tap links. */
export async function notifyAssignmentsRequested(
  job: RotaNotifyJob,
  created: readonly Assignment[],
): Promise<void> {
  for (const a of created) {
    await safely(() =>
      notify(job, {
        kind: "assignmentRequest",
        recipients: [{ kind: "person", personId: a.personId }],
        template: "assignment.requested",
        params: dutyParams(a, job.now, true),
        link: dutyLink(a.id),
        dedupeKey: `assignment-request:${a.id}`,
      }),
    );
  }
}

/**
 * The reminder of one duty (`lead` before the start). Idempotent per duty and lead through the
 * `dedupeKey`; resolves how many messages were sent (0 when it was sent before).
 */
export async function sendDutyReminder(
  job: RotaNotifyJob,
  a: Assignment,
  lead: ReminderLead,
): Promise<number> {
  const { sent } = await notify(job, {
    kind: "assignmentReminder",
    recipients: [{ kind: "person", personId: a.personId }],
    template: "assignment.reminder",
    params: { ...dutyParams(a, job.now, true), lead },
    link: dutyLink(a.id),
    dedupeKey: `rota-reminders:${a.id}:${lead}`,
  });
  return sent;
}

/** A duty was declined (app or one-tap link): the team's leaders are told. No reason, no name. */
export async function notifyAssignmentDeclined(job: RotaNotifyJob, a: Assignment): Promise<void> {
  await safely(async () => {
    const recipients = await leaderRecipients(job, a.teamId, a.personId);
    if (recipients.length === 0) return;
    await notify(job, {
      kind: "assignmentRequest",
      recipients,
      template: "assignment.declined",
      params: { assignmentId: a.id, startsAt: a.startsAt },
      link: dutyLink(a.id),
      dedupeKey: `assignment-declined:${a.id}`,
    });
  });
}

/** A swap was requested: the leaders, and the named substitute or the whole team. */
export async function notifySwapRequested(job: RotaNotifyJob, a: Assignment): Promise<void> {
  const params: OutboxParams = { assignmentId: a.id, startsAt: a.startsAt };
  await safely(async () => {
    const leaders = await leaderRecipients(job, a.teamId, a.personId);
    if (leaders.length > 0) {
      await notify(job, {
        kind: "swapRequest",
        recipients: leaders,
        template: "assignment.swapLeader",
        params,
        link: dutyLink(a.id),
        dedupeKey: `swap-leader:${a.id}`,
      });
    }
  });
  await safely(() =>
    notify(job, {
      kind: "swapRequest",
      recipients: [
        a.swapWithPersonId === null
          ? { kind: "persona", persona: "team" }
          : { kind: "person", personId: a.swapWithPersonId },
      ],
      template: "assignment.swapRequested",
      params,
      link: dutyLink(a.id),
      dedupeKey: `swap-requested:${a.id}`,
    }),
  );
}

/** A colleague took over: the person who gave the duty away is told. */
export async function notifySwapAccepted(
  job: RotaNotifyJob,
  original: Assignment,
  taken: Assignment,
): Promise<void> {
  await safely(() =>
    notify(job, {
      kind: "swapRequest",
      recipients: [{ kind: "person", personId: original.personId }],
      template: "assignment.swapAccepted",
      params: { assignmentId: taken.id, startsAt: taken.startsAt },
      link: dutyLink(taken.id),
      dedupeKey: `swap-accepted:${original.id}`,
    }),
  );
}
