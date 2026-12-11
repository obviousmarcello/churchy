import { repositoriesFor, demoSessionNow, demoTenantIds } from "@/server/data-adapters";
import { WORKSPACE_JOBS } from "./registry";
import { runForEachTenant, type WorkspaceJobDeps } from "./runner";

/** What one press of the demo button did (counts only). */
export type DueJobsRun = { jobs: number; done: number; failed: number };

/**
 * Demo only: runs every registered workspace job once, for the demo tenants, against the demo
 * session's store at `now` (the demo clock; default: the session's clock). The worker itself is off
 * in demo mode, so this is how the demo shows reminders, locks and digests. Idempotency markers
 * live in the session's store, so a second press does not repeat what was done.
 */
export async function runDueWorkspaceJobs(
  sessionId: string | null,
  now: Date = demoSessionNow(sessionId),
): Promise<DueJobsRun> {
  const deps: WorkspaceJobDeps = {
    listTenantIds: async () => demoTenantIds(),
    repositories: () => repositoriesFor(sessionId),
    now: () => now,
    log: () => {},
    error: () => {},
  };
  let done = 0;
  let failed = 0;
  for (const job of WORKSPACE_JOBS) {
    const result = await runForEachTenant(deps, job.queue, job.run);
    done += result.done;
    failed += result.failed;
  }
  return { jobs: WORKSPACE_JOBS.length, done, failed };
}
