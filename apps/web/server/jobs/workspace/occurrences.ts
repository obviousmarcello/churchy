/**
 * Service occurrences (D-63, SDD §24.1).
 *
 * - `occurrences-materialize` (nightly, 02:15 Budapest): makes sure every service the schedule
 *   engine yields for the next 8 weeks has its `service_occurrences` row, through the idempotent
 *   `ensureOccurrence` (AC1). Occurrences are also created lazily when a plan is made.
 * - `occurrences-sync` (every 5 minutes): compares the materialized future occurrences with what
 *   the engine says now. A service that a schedule exception cancelled or moved gets its
 *   occurrence marked `cancelled` / `moved` (with `movedToId`), and if it has a plan or assigned
 *   people, the plan's leader and the team are notified once (AC2: within 5 minutes). Moving the
 *   plan and the team is the *Áthelyezés* action of the plan page. An occurrence whose exception
 *   was removed again is set back to `scheduled`, silently.
 *
 * Idempotent: `ensureOccurrence` is, status writes only happen on a change, and the notification
 * is deduplicated per occurrence and change through `jobMarkers`. Logs carry counts only.
 */
import type {
  Assignment,
  Ctx,
  Repositories,
  ServiceOccurrence,
  ServicePlan,
} from "@churchy/contracts";
import { dayWindow } from "@churchy/events";
import { addDays, formatTime, todayInBudapest } from "@churchy/hu";
import { resolve, toBudapestDate, type Service } from "@churchy/schedule";
import { scheduleInput } from "@/lib/service-schedule/view";
import { notify } from "@/server/notify";
import type { WorkspaceJob } from "./registry";
import type { JobContext, JobResult } from "./runner";

/** How far ahead occurrences are materialized and checked (D-63 AC1). */
export const MATERIALIZE_WEEKS = 8;

const MATERIALIZE_QUEUE = "occurrences-materialize";
const SYNC_QUEUE = "occurrences-sync";

const sameKey = (o: ServiceOccurrence, s: Service) =>
  o.locationId === s.locationId &&
  o.serviceType === s.serviceType &&
  Date.parse(o.startsAt) === Date.parse(s.startsAt);

type Resolved = { live: Service[]; cancelled: Service[] };

async function resolveWindow(
  job: JobContext,
): Promise<{ today: string; to: string; services: Resolved }> {
  const { ctx, repos, now } = job;
  const today = todayInBudapest(now);
  const to = addDays(today, MATERIALIZE_WEEKS * 7);
  const [locations, data] = await Promise.all([
    repos.locations.list(ctx),
    repos.schedule.getScheduleData(ctx),
  ]);
  const all = resolve(scheduleInput({ locations, data }), today, to, { includeCancelled: true });
  return {
    today,
    to,
    services: {
      live: all.filter((s) => s.status !== "cancelled"),
      cancelled: all.filter((s) => s.status === "cancelled"),
    },
  };
}

/** The occurrence row of a resolved service, created if it does not exist yet. */
function ensureFor(repos: Repositories, ctx: Ctx, s: Service): Promise<ServiceOccurrence> {
  return repos.schedule.ensureOccurrence(ctx, {
    locationId: s.locationId,
    startsAt: s.startsAt,
    serviceType: s.serviceType,
    ruleId: s.ruleId,
    exceptionId: s.exceptionId,
  });
}

/** AC1: every service of the next 8 weeks has an occurrence. */
export async function materializeOccurrences(job: JobContext): Promise<JobResult> {
  const { ctx, repos } = job;
  const { services } = await resolveWindow(job);
  let done = 0;
  let failed = 0;
  for (const service of services.live) {
    try {
      await ensureFor(repos, ctx, service);
      done += 1;
    } catch {
      failed += 1; // one service never stops the others; no names in logs
    }
  }
  return { done, failed };
}

type Change = { status: "cancelled"; target: null } | { status: "moved"; target: Service };

/** What happened to a scheduled occurrence that no live service matches any more. */
function changeOf(o: ServiceOccurrence, services: Resolved): Change {
  if (services.cancelled.some((s) => sameKey(o, s))) return { status: "cancelled", target: null };
  // A `modify` exception moved it: the live service of the same day remembers its original time.
  const date = toBudapestDate(o.startsAt);
  const time = formatTime(o.startsAt);
  const moved = services.live.find(
    (s) =>
      s.status === "modified" &&
      s.locationId === o.locationId &&
      s.date === date &&
      s.original !== null &&
      s.original.time === time &&
      s.original.serviceType === o.serviceType,
  );
  return moved ? { status: "moved", target: moved } : { status: "cancelled", target: null };
}

type Affected = { plans: ServicePlan[]; assignments: Assignment[] };

async function affectedBy(repos: Repositories, ctx: Ctx, occurrenceId: string): Promise<Affected> {
  const [plans, assignments] = await Promise.all([
    repos.servicePlans.list(ctx, { occurrenceIds: [occurrenceId] }),
    repos.assignments.list(ctx, {
      occurrenceId,
      statuses: ["requested", "accepted", "swap_requested"],
    }),
  ]);
  return { plans, assignments };
}

/** Tells the plan's leader and the assigned people (D-63 AC2). Dedupe per occurrence and change. */
async function notifyChange(
  job: JobContext,
  occurrence: ServiceOccurrence,
  change: Change,
  newOccurrence: ServiceOccurrence | null,
  affected: Affected,
): Promise<void> {
  const people = new Set<string>([
    ...affected.plans.map((p) => p.leaderPersonId),
    ...affected.assignments.map((a) => a.personId),
  ]);
  if (people.size === 0) return;
  const plan = affected.plans[0];
  await notify(job, {
    kind: "occurrenceMoved",
    recipients: [...people].map((personId) => ({ kind: "person" as const, personId })),
    template: change.status === "cancelled" ? "service.cancelled" : "service.moved",
    params: {
      startsAt: occurrence.startsAt,
      ...(newOccurrence === null ? {} : { newStartsAt: newOccurrence.startsAt }),
      ...(plan === undefined ? {} : { planId: plan.id }),
    },
    link: plan === undefined ? "/munkater/beosztas" : `/munkater/liturgia/${plan.id}`,
    batchKey: `occurrence:${occurrence.id}`,
    dedupeKey: `${SYNC_QUEUE}:${occurrence.id}:${change.status}:${newOccurrence?.id ?? "-"}`,
  });
}

/** AC2: mark cancelled / moved occurrences and tell the people they affect. */
export async function syncOccurrences(job: JobContext): Promise<JobResult> {
  const { ctx, repos, now } = job;
  const { today, to, services } = await resolveWindow(job);
  const window = dayWindow(today, to);
  const upcoming = (await repos.schedule.listOccurrences(ctx, window)).filter(
    (o) => Date.parse(o.startsAt) > now.getTime(),
  );
  let done = 0;
  let failed = 0;
  for (const occurrence of upcoming) {
    try {
      const stillLive = services.live.some((s) => sameKey(occurrence, s));
      if (occurrence.status !== "scheduled") {
        // The exception was removed again: the service is back.
        if (stillLive) {
          await repos.schedule.updateOccurrence(ctx, occurrence.id, {
            status: "scheduled",
            movedToId: null,
          });
          done += 1;
        }
        continue;
      }
      if (stillLive) continue;

      const change = changeOf(occurrence, services);
      const target = change.target === null ? null : await ensureFor(repos, ctx, change.target);
      const updated = await repos.schedule.updateOccurrence(ctx, occurrence.id, {
        status: change.status,
        movedToId: target?.id ?? null,
      });
      await notifyChange(job, updated, change, target, await affectedBy(repos, ctx, occurrence.id));
      done += 1;
    } catch {
      failed += 1;
    }
  }
  return { done, failed };
}

export const occurrenceMaterializeJob: WorkspaceJob = {
  queue: MATERIALIZE_QUEUE,
  cron: "15 2 * * *",
  run: materializeOccurrences,
};

export const occurrenceSyncJob: WorkspaceJob = {
  queue: SYNC_QUEUE,
  cron: "*/5 * * * *",
  run: syncOccurrences,
};
