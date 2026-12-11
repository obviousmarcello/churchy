import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { isContractError, type Attachment, type Ctx, type Repositories } from "@churchy/contracts";
import { detectAttachmentType } from "@/lib/attachments/file-types";
import {
  ATTACHMENT_MAX_BYTES,
  attachmentKey,
  getAttachmentStorage,
  StorageNotConfiguredError,
} from "@/server/attachment-storage";

export type UploadOutcome =
  | { status: "ok"; attachmentId: string; version: number }
  | {
      status:
        | "invalid"
        | "rights"
        | "type"
        | "tooLarge"
        | "blocked"
        | "locked"
        | "notFound"
        | "unavailable";
    };

export type UploadInput = {
  tenantId: string;
  planId: string;
  /** A plan item of the plan, or null for the plan itself. */
  itemId: string | null;
  label: string;
  part: string | null;
  key: string | null;
  rightsConfirmed: boolean;
  /** An external link instead of a file. */
  url: string | null;
  file: File | null;
};

/** `sha256:<hex>` of the file: what the takedown list matches on. */
export const contentHashOf = (bytes: Uint8Array): string =>
  `sha256:${createHash("sha256").update(bytes).digest("hex")}`;

/**
 * Stores one attachment of a plan or plan item (D-65 AC1, AC2, AC5): checks the rights
 * confirmation, the type (by content), the size and the takedown list, puts the bytes into the
 * private storage, then records `media` + `attachments`. The same label supersedes the previous
 * version (the repository numbers it). A failure after the bytes were stored removes them again.
 */
export async function storeAttachment(
  repos: Repositories,
  ctx: Ctx,
  input: UploadInput,
): Promise<UploadOutcome> {
  if (!input.rightsConfirmed) return { status: "rights" };
  const personId = ctx.actor.personId;
  const label = input.label.trim();
  if (personId === null || label === "" || label.length > 200) return { status: "invalid" };
  if ((input.file === null) === (input.url === null)) return { status: "invalid" };

  try {
    const loaded = await repos.servicePlans.get(ctx, input.planId);
    if (loaded === null) return { status: "notFound" };
    if (loaded.plan.status === "locked") return { status: "locked" };
    const ownerType: "plan" | "plan_item" = input.itemId === null ? "plan" : "plan_item";
    const ownerId = input.itemId ?? input.planId;
    if (input.itemId !== null && !loaded.items.some((i) => i.id === input.itemId)) {
      return { status: "notFound" };
    }
    const common = {
      ownerType,
      ownerId,
      label,
      part: input.part?.trim() || null,
      key: (input.key || null) as Attachment["key"],
      rightsConfirmed: true as const,
      rightsConfirmedBy: personId,
    };

    if (input.url !== null) {
      let parsed: URL;
      try {
        parsed = new URL(input.url);
      } catch {
        return { status: "invalid" };
      }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { status: "invalid" };
      const created = await repos.attachments.create(ctx, {
        ...common,
        kind: "link",
        url: parsed.href,
        mediaId: null,
        contentHash: null,
      });
      return { status: "ok", attachmentId: created.id, version: created.version };
    }

    const file = input.file as File;
    if (file.size > ATTACHMENT_MAX_BYTES) return { status: "tooLarge" };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = detectAttachmentType(file.name, bytes);
    if (type === null) return { status: "type" };
    const contentHash = contentHashOf(bytes);
    if (await repos.attachments.isHashBlocked(ctx, contentHash)) return { status: "blocked" };

    const storage = getAttachmentStorage(ctx.actor.userId);
    const key = attachmentKey(input.tenantId, randomUUID());
    await storage.put(input.tenantId, key, bytes, { contentType: type.mime });
    try {
      const media = await repos.media.create(ctx, {
        kind: type.mediaKind,
        filename: file.name.slice(0, 200),
        mimeType: type.mime,
        storageKey: key,
        bytes: bytes.byteLength,
        // images are sheet music or charts, not website content
        decorative: type.mediaKind === "image",
        visibility: "private",
      });
      try {
        const created = await repos.attachments.create(ctx, {
          ...common,
          kind: type.kind,
          mediaId: media.id,
          url: null,
          contentHash,
        });
        return { status: "ok", attachmentId: created.id, version: created.version };
      } catch (error) {
        await repos.media.delete(ctx, media.id).catch(() => undefined);
        throw error;
      }
    } catch (error) {
      await storage.delete(input.tenantId, [key]);
      throw error;
    }
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) return { status: "unavailable" };
    if (isContractError(error, "NOT_FOUND")) return { status: "notFound" };
    if (isContractError(error, "CONFLICT")) return { status: "blocked" };
    if (isContractError(error)) return { status: "invalid" };
    throw error;
  }
}
