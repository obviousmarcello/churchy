import type { Ctx, OutboxRecipient, Repositories } from "@churchy/contracts";
import { memberMayApprovePlans } from "@/server/session";

/**
 * The active members who may approve worship plans (decided by `can()`, see
 * `memberMayApprovePlans`), without the person who is acting. Request-side only: it reads the
 * session seam, so the background jobs never import it.
 */
export async function planApproverRecipients(
  ctx: Ctx,
  repos: Repositories,
): Promise<OutboxRecipient[]> {
  const members = await repos.members.list(ctx);
  return members
    .filter((m) => m.userId !== ctx.actor.userId && memberMayApprovePlans(m))
    .map((m): OutboxRecipient => ({ kind: "user", userId: m.userId }));
}
