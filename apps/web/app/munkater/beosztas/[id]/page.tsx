import { notFound, redirect } from "next/navigation";
import { can } from "@churchy/policy";
import { todayInBudapest } from "@churchy/hu";
import { MONTH_PARAM, monthOf } from "@/lib/rota/month";
import { getMemberEnv } from "@/server/workspace";

/**
 * Link target of a duty (push, e-mail): opens the month and team of the assignment in the rota.
 * Only the assigned person and the team's leaders may follow it; everybody else gets a 404.
 */
export default async function RotaDutyPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, env] = await Promise.all([params, getMemberEnv()]);
  const assignment = await env.repos.assignments.get(env.ctx, id);
  if (
    assignment === null ||
    !can(env.actor, "rota.view", { tenantId: env.tenantId }) ||
    (assignment.personId !== env.me?.personId &&
      !can(env.actor, "assignment.manage", { tenantId: env.tenantId, teamId: assignment.teamId }))
  ) {
    notFound();
  }
  const month = monthOf(todayInBudapest(new Date(assignment.startsAt)));
  redirect(`/munkater/beosztas?csapat=${assignment.teamId}&${MONTH_PARAM}=${month}`);
}
