import type { Attachment, Ctx, Media, Repositories } from "@churchy/contracts";
import { can, type Actor, type ServicePlanResource } from "@churchy/policy";
import { planAssignments, planViewResources } from "@/server/worship";

/**
 * Who may see a workspace attachment (D-65 AC4, SDD §24.5): the people who may see the plan it
 * belongs to (assigned people, the owning team, music leads, leaders: `attachment.view`). An
 * attachment of a plan item is checked through its plan (`planHint` names it; the item must belong
 * to that plan). Attachments of songs and arrangements have no plan: they are checked as church-wide
 * (`teamId` null, nobody assigned), so only the roles that see every plan get them.
 */
export interface ResolvedAttachment {
  attachment: Attachment;
  /** Resources `attachment.view` is checked against (any one passing is enough). */
  resources: ServicePlanResource[];
  /** The plan the attachment belongs to, or null (song, arrangement). */
  planId: string | null;
}

export async function resolveAttachment(
  repos: Repositories,
  ctx: Ctx,
  tenantId: string,
  id: string,
  planHint: string | null,
): Promise<ResolvedAttachment | null> {
  const attachment = await repos.attachments.get(ctx, id);
  if (attachment === null) return null;
  if (attachment.ownerType === "song" || attachment.ownerType === "arrangement") {
    return {
      attachment,
      resources: [{ tenantId, teamId: null, assignedPersonIds: [] }],
      planId: null,
    };
  }
  const planId = attachment.ownerType === "plan" ? attachment.ownerId : planHint;
  if (planId === null) return null;
  const loaded = await repos.servicePlans.get(ctx, planId);
  if (loaded === null) return null;
  if (
    attachment.ownerType === "plan_item" &&
    !loaded.items.some((item) => item.id === attachment.ownerId)
  ) {
    return null;
  }
  const resources = planViewResources(tenantId, await planAssignments(repos, ctx, loaded.plan));
  return { attachment, resources, planId };
}

/** The resource to pass to `can("attachment.view", …)`: the first that allows, else the first. */
export function viewResourceFor(
  actor: Actor,
  resources: readonly ServicePlanResource[],
): ServicePlanResource | null {
  return resources.find((r) => can(actor, "attachment.view", r)) ?? resources[0] ?? null;
}

/** What the UI shows of one attachment version (no storage keys, no hash). */
export interface AttachmentView {
  id: string;
  ownerType: Attachment["ownerType"];
  ownerId: string;
  label: string;
  part: string | null;
  key: string | null;
  kind: Attachment["kind"];
  version: number;
  disabled: boolean;
  /** External link (kind `link`); files are reached through `/munkater/csatolmany/<id>`. */
  url: string | null;
  fileName: string | null;
  mimeType: string | null;
  bytes: number | null;
  createdAt: string;
  /** Person who confirmed the rights on upload. */
  uploadedBy: string;
}

export function toAttachmentView(a: Attachment, media: Media | undefined): AttachmentView {
  return {
    id: a.id,
    ownerType: a.ownerType,
    ownerId: a.ownerId,
    label: a.label,
    part: a.part,
    key: a.key,
    kind: a.kind,
    version: a.version,
    disabled: a.disabled,
    url: a.url,
    fileName: media?.filename ?? null,
    mimeType: media?.mimeType ?? null,
    bytes: media?.bytes ?? null,
    createdAt: a.createdAt,
    uploadedBy: a.rightsConfirmedBy,
  };
}

/** Attachments of a plan and of each of its items, full history, with their media rows. */
export async function loadPlanAttachments(
  repos: Repositories,
  ctx: Ctx,
  planId: string,
  itemIds: readonly string[],
  options: { includeDisabled: boolean },
): Promise<{ plan: AttachmentView[]; items: Map<string, AttachmentView[]> }> {
  const owners = [
    { ownerType: "plan" as const, ownerId: planId },
    ...itemIds.map((ownerId) => ({ ownerType: "plan_item" as const, ownerId })),
  ];
  const lists = await Promise.all(
    owners.map((owner) =>
      repos.attachments.listByOwner(ctx, owner, {
        history: true,
        includeDisabled: options.includeDisabled,
      }),
    ),
  );
  const mediaIds = [
    ...new Set(lists.flat().flatMap((a) => (a.mediaId === null ? [] : [a.mediaId]))),
  ];
  const media = new Map(
    (mediaIds.length === 0 ? [] : await repos.media.getMany(ctx, mediaIds)).map((m) => [m.id, m]),
  );
  const views = lists.map((list) =>
    list.map((a) => toAttachmentView(a, a.mediaId === null ? undefined : media.get(a.mediaId))),
  );
  return {
    plan: views[0] ?? [],
    items: new Map(itemIds.map((id, i) => [id, views[i + 1] ?? []])),
  };
}
