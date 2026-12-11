"use server";

import { can } from "@churchy/policy";
import type { OfflineAttachmentRef } from "@/lib/offline-plans/shared";
import { moduleOnFor } from "@/server/modules";
import { withPolicy, type PolicyScope } from "@/server/policy";
import { getRequestRepositories } from "@/server/repositories";
import { getRequestContext } from "@/server/session";
import { planAssignments, planViewResources } from "@/server/worship";
import { offlineAttachmentRefs } from "@/server/worship/offline";

async function viewResource(scope: PolicyScope, planId: string) {
  const { tenantId } = await getRequestContext();
  if (tenantId === undefined || !(await moduleOnFor("ws.worship"))) return null;
  const repos = await getRequestRepositories();
  const loaded = await repos.servicePlans.get(scope.ctx, planId);
  if (loaded === null) return null;
  const resources = planViewResources(
    tenantId,
    await planAssignments(repos, scope.ctx, loaded.plan),
  );
  return resources.find((r) => can(scope.actor, "servicePlan.view", r)) ?? resources[0] ?? null;
}

/**
 * Fresh download references (URL valid for about 5 minutes, stable offline path) for the
 * attachments of a plan, for "Offline mentés". The URL source is the seam
 * `attachmentDownloadUrl()` in `server/worship/offline.ts` (connected to the signed-URL
 * attachment route, `/munkater/csatolmany/<id>?terv=<plan id>&letoltes=1`). Returns `[]` when nothing can be saved.
 */
export const getOfflineAttachmentUrls = withPolicy(
  "servicePlan.view",
  viewResource,
  async (scope, planId: string): Promise<OfflineAttachmentRef[]> => {
    const repos = await getRequestRepositories();
    const loaded = await repos.servicePlans.get(scope.ctx, planId);
    if (loaded === null) return [];
    return offlineAttachmentRefs(repos, scope.ctx, loaded.plan, loaded.items);
  },
);
