import { systemCtx, type Ctx, type Repositories } from "@churchy/contracts";

// Runner of the workspace jobs (rooms, rota, plans, events, HR, digests): one function per queue
// that works on ONE tenant, run for every tenant in turn. Unlike the music jobs (`handlers.ts`,
// supabase-js), these go through the repository interfaces, with the adapter selected per module
// like in the web app, so the same job runs against the mock store (demo) and the database
// (worker). One tenant's failure is logged and never stops the others. Logs carry counts and
// tenant ids only, never names or content. Runbook: docs/runbooks/jobs-worker.md.

export { systemCtx };

export type WorkspaceJobDeps = {
  listTenantIds(): Promise<string[]>;
  /** Adapter selected per module, like the web app. */
  repositories(): Repositories;
  /** Demo clock in the demo, real clock in the worker. */
  now(): Date;
  /** Counts + tenant ids only. */
  log(message: string): void;
  error(message: string, error: unknown): void;
};

export type JobContext = { ctx: Ctx; repos: Repositories; now: Date; tenantId: string };
export type JobResult = { done: number; failed?: number };

/** Runs `run` per tenant with a system ctx; one tenant's failure is logged and never stops the others. */
export async function runForEachTenant(
  deps: WorkspaceJobDeps,
  name: string,
  run: (job: JobContext) => Promise<JobResult>,
): Promise<{ tenants: number; failed: number; done: number }> {
  const tenantIds = await deps.listTenantIds();
  const repos = deps.repositories();
  let failed = 0;
  let done = 0;
  let failedItems = 0;
  for (const tenantId of tenantIds) {
    try {
      const result = await run({ ctx: systemCtx(tenantId), repos, now: deps.now(), tenantId });
      done += result.done;
      failedItems += result.failed ?? 0;
    } catch (error) {
      failed++;
      deps.error(`[jobs] ${name} failed for church ${tenantId}:`, error);
    }
  }
  if (done > 0 || failedItems > 0 || failed > 0) {
    deps.log(
      `[jobs] ${name}: ${done} done, ${failedItems} failed items, ${failed} of ${tenantIds.length} churches failed`,
    );
  }
  return { tenants: tenantIds.length, failed, done };
}
