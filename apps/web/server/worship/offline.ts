import type { Ctx, Repositories, Attachment, ServicePlan, PlanItem } from "@churchy/contracts";
import {
  offlineFilePath,
  type OfflineAttachmentRef,
  type OfflinePlanData,
} from "@/lib/offline-plans/shared";

/**
 * Server side of the offline plans (D-69 AC3). Everything is read with the request's ctx, after the
 * caller has checked `servicePlan.view` for the plan (page: `canViewPlan`, action: `withPolicy`).
 */

/**
 * The one place that turns an attachment into a URL the service worker can fetch: the
 * session-bound download route of D-65, `GET /munkater/csatolmany/<id>?terv=<plan id>&letoltes=1`.
 * The route checks `attachment.view` for the plan and answers with a 302 to a storage URL that
 * lives 5 minutes, so callers must ask for the URL right before each download (see
 * `offlineAttachmentRefs`); `terv` names the plan and is required for plan-item attachments.
 * An attachment without a stored file (`mediaId` null, i.e. an external link) is not saved offline.
 *
 * OPEN ITEM (test pass): with the live Supabase storage the redirect target is cross-origin, so
 * the response the service worker caches may be opaque or CORS-limited. Verify that the cached
 * copy can be read back offline; if not, the route should stream the bytes (or storage CORS must
 * allow the app origin).
 */
export function attachmentDownloadUrl(attachment: Attachment, planId: string): string | null {
  if (attachment.mediaId === null || attachment.kind === "link") return null;
  const query = new URLSearchParams({ terv: planId, letoltes: "1" });
  return `/munkater/csatolmany/${encodeURIComponent(attachment.id)}?${query.toString()}`;
}

/** Attachments of the plan, its items and the songs/arrangements on it (newest version, not disabled). */
export async function planAttachments(
  repos: Repositories,
  ctx: Ctx,
  plan: ServicePlan,
  items: readonly PlanItem[],
): Promise<{ attachment: Attachment; itemIds: string[] }[]> {
  const found = new Map<string, { attachment: Attachment; itemIds: string[] }>();
  const add = (list: Attachment[], itemId: string | null) => {
    for (const attachment of list) {
      const entry = found.get(attachment.id) ?? { attachment, itemIds: [] };
      if (itemId !== null && !entry.itemIds.includes(itemId)) entry.itemIds.push(itemId);
      found.set(attachment.id, entry);
    }
  };
  add(await repos.attachments.listByOwner(ctx, { ownerType: "plan", ownerId: plan.id }), null);
  for (const item of items) {
    add(
      await repos.attachments.listByOwner(ctx, { ownerType: "plan_item", ownerId: item.id }),
      item.id,
    );
    if (item.songId !== null) {
      add(
        await repos.attachments.listByOwner(ctx, { ownerType: "song", ownerId: item.songId }),
        item.id,
      );
    }
    if (item.arrangementId !== null) {
      add(
        await repos.attachments.listByOwner(ctx, {
          ownerType: "arrangement",
          ownerId: item.arrangementId,
        }),
        item.id,
      );
    }
  }
  return [...found.values()];
}

/** The JSON of the offline view (also what the reconnect check compares). */
export async function buildOfflinePlanData(
  repos: Repositories,
  ctx: Ctx,
  plan: ServicePlan,
  items: readonly PlanItem[],
): Promise<OfflinePlanData> {
  const attachments = await planAttachments(repos, ctx, plan, items);
  return {
    planId: plan.id,
    title: plan.title,
    updatedAt: plan.updatedAt,
    status: plan.status,
    ownerPersonId: ctx.actor.personId ?? "",
    items: items.map((i) => ({
      id: i.id,
      position: i.position,
      type: i.type,
      title: i.title,
      keyOverride: i.keyOverride,
      songId: i.songId,
      verses: i.verses,
      durationS: i.durationS,
      notes: i.notes,
      responsiblePersonId: i.responsiblePersonId,
      attachmentIds: attachments
        .filter((a) => a.itemIds.includes(i.id))
        .map((a) => a.attachment.id),
    })),
  };
}

/** Download references for the plan's attachments, with a fresh URL each (call right before saving). */
export async function offlineAttachmentRefs(
  repos: Repositories,
  ctx: Ctx,
  plan: ServicePlan,
  items: readonly PlanItem[],
): Promise<OfflineAttachmentRef[]> {
  const refs: OfflineAttachmentRef[] = [];
  for (const { attachment } of await planAttachments(repos, ctx, plan, items)) {
    const url = attachmentDownloadUrl(attachment, plan.id);
    if (url === null) continue;
    refs.push({
      id: attachment.id,
      label: attachment.label,
      kind: attachment.kind,
      url,
      path: offlineFilePath(plan.id, attachment.id),
    });
  }
  return refs;
}
