/**
 * Plan lifecycle jobs (D-68, SDD §24.3).
 *
 * - `plan-auto-lock` (hourly): an `approved` plan is locked 6 hours after the end of its service
 *   (`autoLockDue`, the same rule the plan page documents). Locking writes the song usages of the
 *   plan (AC4: one per distinct song, dated by the service in Europe/Budapest), which the usage
 *   reports read. A plan locked within the last 3 days that has no usages yet (the write failed
 *   after the lock) is caught up on the next run; the write replaces, so it is idempotent.
 * - `plan-change-summary` (every 10 minutes): after approval the plan may still be edited. Once a
 *   plan has been quiet for 10 minutes, ONE summary of everything that differs from the approved
 *   snapshot (added / removed / reordered items, key changes) goes to its leader and team through
 *   `notify()` (AC3). The same state is announced once (`jobMarkers`); a later edit batch is a new
 *   state and gets its own summary. Counts only: item titles never leave the plan page.
 */
import type { Ctx, Repositories, ServicePlan } from "@churchy/contracts";
import { addDays, todayInBudapest } from "@churchy/hu";
import { autoLockDue } from "@/lib/worship/plan-flow";
import { planWhenFor } from "@/server/worship";
import { notifyPlanChanges } from "@/server/worship/plan-notify";
import type { WorkspaceJob } from "./registry";
import type { JobContext, JobResult } from "./runner";

/** A plan must be unedited this long before its change summary goes out. */
const QUIET_MS = 10 * 60_000;
/** How long after locking a missing usage write is still caught up. */
const CATCH_UP_DAYS = 3;
const HOUR_MS = 3_600_000;

async function writeUsages(
  repos: Repositories,
  ctx: Ctx,
  planId: string,
  startsAt: string,
): Promise<void> {
  await repos.servicePlans.recordSongUsages(ctx, planId, todayInBudapest(new Date(startsAt)));
}

export async function autoLockPlans(job: JobContext): Promise<JobResult> {
  const { ctx, repos, now } = job;
  const today = todayInBudapest(now);
  let done = 0;
  let failed = 0;

  const approved = await repos.servicePlans.list(ctx, { status: "approved" });
  for (const plan of approved) {
    try {
      const when = await planWhenFor(repos, ctx, today, plan);
      if (when.startsAt === null || when.endsAt === null) continue;
      if (!autoLockDue(plan.status, when.endsAt, now)) continue;
      await repos.servicePlans.setStatus(ctx, plan.id, "locked");
      done += 1;
      await writeUsages(repos, ctx, plan.id, when.startsAt);
    } catch {
      failed += 1; // the catch-up below retries a missing usage write; no names in logs
    }
  }

  // Catch-up: recently locked plans whose usages were not written.
  const since = now.getTime() - CATCH_UP_DAYS * 24 * HOUR_MS;
  const recentlyLocked = (await repos.servicePlans.list(ctx, { status: "locked" })).filter(
    (p) => p.lockedAt !== null && Date.parse(p.lockedAt) >= since,
  );
  if (recentlyLocked.length > 0) {
    const written = new Set(
      (
        await repos.servicePlans.listSongUsages(ctx, {
          from: addDays(today, -(CATCH_UP_DAYS + 7)),
          to: addDays(today, 1),
        })
      ).map((u) => u.planId),
    );
    for (const plan of recentlyLocked) {
      if (written.has(plan.id)) continue;
      try {
        const when = await planWhenFor(repos, ctx, today, plan);
        if (when.startsAt !== null) await writeUsages(repos, ctx, plan.id, when.startsAt);
      } catch {
        failed += 1;
      }
    }
  }
  return { done, failed };
}

export async function sendPlanChangeSummaries(job: JobContext): Promise<JobResult> {
  const { ctx, repos, now } = job;
  const today = todayInBudapest(now);
  const approved = (await repos.servicePlans.list(ctx, { status: "approved" })).filter(
    (p: ServicePlan) =>
      p.approvedSnapshot !== null && now.getTime() - Date.parse(p.updatedAt) >= QUIET_MS,
  );
  let done = 0;
  let failed = 0;
  for (const plan of approved) {
    try {
      const loaded = await repos.servicePlans.get(ctx, plan.id);
      if (loaded === null) continue;
      const when = await planWhenFor(repos, ctx, today, loaded.plan);
      const result = await notifyPlanChanges(
        { ctx, repos, now },
        loaded.plan,
        loaded.items,
        when.startsAt,
      );
      if (result.sent > 0) done += 1;
    } catch {
      failed += 1;
    }
  }
  return { done, failed };
}

export const planAutoLockJob: WorkspaceJob = {
  queue: "plan-auto-lock",
  cron: "5 * * * *",
  run: autoLockPlans,
};

export const planChangeSummaryJob: WorkspaceJob = {
  queue: "plan-change-summary",
  cron: "*/10 * * * *",
  run: sendPlanChangeSummaries,
};
