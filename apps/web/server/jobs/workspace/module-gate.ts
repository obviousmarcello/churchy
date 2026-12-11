/**
 * Whether a workspace module is on for a church, for background jobs (the request-bound
 * `moduleOnFor()` needs cookies and a request). Same rule as `server/modules.ts`: the plan
 * includes the module AND the church did not switch it off (`moduleEnabled`). Reads only through
 * the repositories of the job, so it works with the mock store (demo) and the database (worker).
 * A failing read answers `fallback`.
 */
import type { WorkspaceModuleKey } from "@churchy/contracts";
import { entitlements } from "@/lib/plans/entitlements";
import { moduleEnabled } from "@/lib/workspace/plan-tier";
import type { JobContext } from "./runner";

export async function workspaceModuleOn(
  job: Pick<JobContext, "ctx" | "repos">,
  key: WorkspaceModuleKey,
  fallback: boolean,
): Promise<boolean> {
  try {
    const [tenant, sources] = await Promise.all([
      job.repos.tenants.current(job.ctx),
      job.repos.billing.getEntitlementSources(job.ctx),
    ]);
    if (tenant === null) return false;
    return moduleEnabled(entitlements(sources), tenant.siteConfig.workspaceModules, key);
  } catch {
    return fallback;
  }
}
