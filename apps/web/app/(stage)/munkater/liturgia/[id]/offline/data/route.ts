import { NextResponse } from "next/server";
import { getMemberEnv } from "@/server/workspace";
import { requireWorkspaceModule } from "@/server/workspace-nav";
import { canViewPlan, planAssignments, planViewResources } from "@/server/worship";
import { buildOfflinePlanData } from "@/server/worship/offline";

/**
 * JSON of one plan for the offline copy and the reconnect check (D-69 AC3): the same authorised
 * view as the offline page (`servicePlan.view`), nothing else. Never cached by the server; the
 * service worker keeps the saved copy per plan.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireWorkspaceModule("ws.worship");
  const { id } = await params;
  const { repos, ctx, actor, tenantId } = await getMemberEnv();
  const loaded = await repos.servicePlans.get(ctx, id);
  if (loaded === null) return new NextResponse(null, { status: 404 });
  const assignments = await planAssignments(repos, ctx, loaded.plan);
  if (!canViewPlan(actor, planViewResources(tenantId, assignments))) {
    return new NextResponse(null, { status: 404 });
  }
  const data = await buildOfflinePlanData(repos, ctx, loaded.plan, loaded.items);
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
