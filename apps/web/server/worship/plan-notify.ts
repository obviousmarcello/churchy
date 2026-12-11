/**
 * Plan notifications (D-68, SDD §24.3): review requested, approved, mentioned in a comment, and
 * the batched summary of edits after approval. Everything goes through `notify()` (preferences,
 * quiet hours, batching), the same for the mock and the DB adapter, so neither repository sends
 * anything itself. Messages carry the plan reference (id and link) and counts only: never item
 * titles or comment text (D-54 AC4).
 */
import type {
  Ctx,
  OutboxRecipient,
  PlanItem,
  Repositories,
  ServicePlan,
} from "@churchy/contracts";
import { diffPlan, type PlanDiff } from "@/lib/worship/plan-flow";
import { notify, type NotifyResult } from "@/server/notify";
import { planAssignments } from "@/server/worship";

type NotifyJob = { ctx: Ctx; repos: Repositories; now: Date };

const NONE: NotifyResult = { sent: 0, skipped: 0 };

/** Where the plan lives in the workspace. */
export const planLink = (planId: string): string => `/munkater/liturgia/${planId}`;

const personRecipient = (personId: string): OutboxRecipient => ({ kind: "person", personId });

/** The plan went to review: the approvers hear about it. */
export async function notifyPlanReview(
  job: NotifyJob,
  plan: ServicePlan,
  /** The approvers (`planApproverRecipients`; the caller resolves them, the worker never reads sessions). */
  recipients: readonly OutboxRecipient[],
): Promise<NotifyResult> {
  if (recipients.length === 0) return NONE;
  return notify(job, {
    kind: "planReview",
    recipients: [...recipients],
    template: "plan.reviewRequested",
    params: { planId: plan.id },
    link: planLink(plan.id),
    batchKey: `plan:${plan.id}:review`,
  });
}

/** The plan was approved: its leader hears about it (unless the leader approved it). */
export async function notifyPlanApproved(job: NotifyJob, plan: ServicePlan): Promise<NotifyResult> {
  if (job.ctx.actor.personId === plan.leaderPersonId) return NONE;
  return notify(job, {
    kind: "planApproved",
    recipients: [personRecipient(plan.leaderPersonId)],
    template: "plan.approved",
    params: { planId: plan.id },
    link: planLink(plan.id),
    batchKey: `plan:${plan.id}:approved`,
  });
}

/** People mentioned in a comment hear about it; the comment text never leaves the workspace. */
export async function notifyMentions(
  job: NotifyJob,
  plan: ServicePlan,
  mentions: readonly string[],
): Promise<NotifyResult> {
  const recipients = [...new Set(mentions)]
    .filter((personId) => personId !== job.ctx.actor.personId)
    .map(personRecipient);
  if (recipients.length === 0) return NONE;
  return notify(job, {
    kind: "mention",
    recipients,
    template: "plan.mention",
    params: { planId: plan.id },
    link: planLink(plan.id),
    batchKey: `plan:${plan.id}:mention`,
  });
}

/** Counts of a diff, the only thing the summary carries. */
export function diffCounts(diff: PlanDiff) {
  return {
    added: diff.added.length,
    removed: diff.removed.length,
    moved: diff.moved.length,
    keyChanges: diff.keyChanges.length,
  };
}

/** Short stable fingerprint of a diff, so the same unreported state is announced once. */
export function diffFingerprint(diff: PlanDiff): string {
  const text = [
    diff.added.map((i) => i.id),
    diff.removed.map((i) => i.id),
    diff.moved.map((m) => `${m.item.id}:${m.from}>${m.to}`),
    diff.keyChanges.map((k) => `${k.item.id}:${k.from ?? ""}>${k.to ?? ""}`),
  ]
    .map((part) => part.join(","))
    .join("|");
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

/**
 * ONE summary of the edits made to an approved plan since its approval (D-68 AC3): to the plan's
 * leader and its assigned team, except the person who edited. `batchKey` per plan folds repeated
 * summaries within 10 minutes; `dedupeKey` makes a repeat of the same state send nothing.
 */
export async function notifyPlanChanges(
  job: NotifyJob,
  plan: ServicePlan,
  items: readonly PlanItem[],
  startsAt: string | null,
): Promise<NotifyResult> {
  if (plan.status !== "approved" || plan.approvedSnapshot === null) return NONE;
  const diff = diffPlan(plan.approvedSnapshot, items);
  if (diff.empty) return NONE;
  const assigned = (await planAssignments(job.repos, job.ctx, plan))
    .filter((a) => a.status !== "cancelled" && a.status !== "declined")
    .map((a) => a.personId);
  const recipients = [...new Set([plan.leaderPersonId, ...assigned])]
    .filter((personId) => personId !== job.ctx.actor.personId)
    .map(personRecipient);
  if (recipients.length === 0) return NONE;
  return notify(job, {
    kind: "planChanged",
    recipients,
    template: "service.planChanged",
    params: { planId: plan.id, ...diffCounts(diff), startsAt },
    link: planLink(plan.id),
    batchKey: `plan:${plan.id}:changes`,
    dedupeKey: `plan-changes:${plan.id}:${diffFingerprint(diff)}`,
  });
}
