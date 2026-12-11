"use server";

import { revalidatePath } from "next/cache";
import { isContractError } from "@churchy/contracts";
import { getAttachmentStorage } from "@/server/attachment-storage";
import { moduleOnFor } from "@/server/modules";
import { withPolicy, type PolicyScope } from "@/server/policy";
import { getRequestRepositories } from "@/server/repositories";
import { getRequestContext } from "@/server/session";

/**
 * Mutations of workspace attachments other than the upload (the upload is the multipart route
 * `app/munkater/csatolmany/route.ts`): delete one version (D-65 AC2) and takedown by content hash
 * (AC5). Both go through `withPolicy()`.
 */

type Outcome = "ok" | "invalid" | "notFound";

async function forPlan(_scope: PolicyScope, ..._args: unknown[]) {
  const { tenantId } = await getRequestContext();
  return tenantId === undefined || !(await moduleOnFor("ws.worship"))
    ? null
    : { tenantId, teamId: null };
}

/** Takedown is the leaders' call (`servicePlan.approve`, music leaders only where the church allows it is not enough). */
async function forTakedown(_scope: PolicyScope, ..._args: unknown[]) {
  const { tenantId } = await getRequestContext();
  return tenantId === undefined || !(await moduleOnFor("ws.worship"))
    ? null
    : { tenantId, teamId: null, musicLeaderMayApprove: false };
}

/** Delete one version of an attachment of a plan or plan item, with its stored file. */
export const deleteAttachmentVersion = withPolicy(
  "servicePlan.edit",
  forPlan,
  async (scope, planId: string, attachmentId: string): Promise<Outcome> => {
    try {
      const repos = await getRequestRepositories();
      const attachment = await repos.attachments.get(scope.ctx, attachmentId);
      if (attachment === null) return "notFound";
      if (attachment.ownerType !== "plan" && attachment.ownerType !== "plan_item") return "invalid";
      const plan = await repos.servicePlans.get(scope.ctx, planId);
      if (plan === null || plan.plan.status === "locked") return "invalid";
      const belongs =
        attachment.ownerType === "plan"
          ? attachment.ownerId === planId
          : plan.items.some((i) => i.id === attachment.ownerId);
      if (!belongs) return "notFound";
      const media = attachment.mediaId
        ? await repos.media.get(scope.ctx, attachment.mediaId)
        : null;
      await repos.attachments.delete(scope.ctx, attachmentId);
      if (media !== null) {
        await repos.media.delete(scope.ctx, media.id);
        await getAttachmentStorage(scope.ctx.actor.userId).delete(scope.resource.tenantId, [
          media.storageKey,
        ]);
      }
      revalidatePath(`/munkater/liturgia/${planId}`);
      return "ok";
    } catch (error) {
      if (isContractError(error, "NOT_FOUND")) return "notFound";
      if (isContractError(error)) return "invalid";
      throw error;
    }
  },
);

/**
 * Takedown by content hash (D-65 AC5, SDD §24.5): every attachment with the same file content is
 * disabled in this church and the hash is blocked, so the file can neither be served nor uploaded
 * again. Logged with ids only (no names, no content).
 */
export const takedownAttachment = withPolicy(
  "servicePlan.approve",
  forTakedown,
  async (scope, planId: string, attachmentId: string, reason: string): Promise<Outcome> => {
    try {
      const repos = await getRequestRepositories();
      const attachment = await repos.attachments.get(scope.ctx, attachmentId);
      if (attachment === null) return "notFound";
      if (attachment.contentHash === null) return "invalid"; // a link has no file to take down
      const disabled = await repos.attachments.disableByHash(
        scope.ctx,
        attachment.contentHash,
        reason.trim().slice(0, 300) || null,
      );
      console.info(
        `[attachments] takedown by person ${scope.ctx.actor.personId ?? "-"}: attachment ${attachmentId}, ${disabled} disabled`,
      );
      revalidatePath(`/munkater/liturgia/${planId}`);
      return "ok";
    } catch (error) {
      if (isContractError(error, "NOT_FOUND")) return "notFound";
      if (isContractError(error)) return "invalid";
      throw error;
    }
  },
);
