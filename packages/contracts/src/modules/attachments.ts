import { z } from "zod";
import type { Ctx } from "../ctx";
import { IdSchema, IsoDateTimeSchema, MusicalKeySchema, TextSchema } from "../primitives";

export const AttachmentOwnerTypeSchema = z.enum(["song", "arrangement", "plan", "plan_item"]);
export type AttachmentOwnerType = z.infer<typeof AttachmentOwnerTypeSchema>;

export const AttachmentKindSchema = z.enum([
  "sheet_music",
  "chord_chart",
  "lyrics",
  "audio",
  "musicxml",
  "image",
  "link",
  "other",
]);

/**
 * `attachments` (SDD §24.2, §24.5). Internal only — never public. A new upload with the same
 * `(ownerType, ownerId, label)` supersedes the previous version.
 */
export const AttachmentSchema = z.object({
  id: IdSchema,
  tenantId: IdSchema,
  ownerType: AttachmentOwnerTypeSchema,
  ownerId: IdSchema,
  mediaId: IdSchema.nullable(),
  url: z.url().nullable(),
  kind: AttachmentKindSchema,
  label: TextSchema,
  part: z.string().max(60).nullable(),
  key: MusicalKeySchema.nullable(),
  version: z.number().int().positive(),
  supersedesId: IdSchema.nullable(),
  /** Person who ticked *„Jogosult vagyok megosztani…”* (C-10). */
  rightsConfirmedBy: IdSchema,
  /** SHA-256 of the file, for platform-wide takedown. */
  contentHash: z.string().nullable(),
  /** Disabled by takedown. */
  disabled: z.boolean(),
  createdAt: IsoDateTimeSchema,
});
export type Attachment = z.infer<typeof AttachmentSchema>;

export const AttachmentInputSchema = z
  .object({
    ownerType: AttachmentOwnerTypeSchema,
    ownerId: IdSchema,
    mediaId: IdSchema.nullable().default(null),
    url: z.url().nullable().default(null),
    kind: AttachmentKindSchema,
    label: TextSchema,
    part: z.string().max(60).nullable().default(null),
    key: MusicalKeySchema.nullable().default(null),
    contentHash: z.string().nullable().default(null),
    /** The rights-confirmation checkbox is mandatory. */
    rightsConfirmed: z.literal(true),
    rightsConfirmedBy: IdSchema,
  })
  .refine((a) => (a.mediaId === null) !== (a.url === null), {
    message: "Exactly one of mediaId or url is required",
    path: ["mediaId"],
  });
export type AttachmentInput = z.input<typeof AttachmentInputSchema>;

/**
 * `attachment_takedowns` (SDD §24.5): a content hash that was taken down. A blocked hash can no
 * longer be served (its attachments are disabled) and `create` refuses to attach it again.
 */
export const AttachmentTakedownSchema = z.object({
  tenantId: IdSchema,
  contentHash: z.string().min(1),
  reason: z.string().max(300).nullable(),
  /** Person who took the file down. */
  createdBy: IdSchema.nullable(),
  createdAt: IsoDateTimeSchema,
});
export type AttachmentTakedown = z.infer<typeof AttachmentTakedownSchema>;

/** Module `attachments` — versioned sheet music, charts, audio for songs and plans (D-65). */
export interface AttachmentRepo {
  /**
   * Attachments of an owner: newest version per label (or full history), excluding disabled
   * ones unless `includeDisabled`.
   */
  listByOwner(
    ctx: Ctx,
    owner: { ownerType: AttachmentOwnerType; ownerId: string },
    options?: { history?: boolean; includeDisabled?: boolean },
  ): Promise<Attachment[]>;
  /** One attachment, or null (anonymous: always null). */
  get(ctx: Ctx, id: string): Promise<Attachment | null>;
  /**
   * Tenant ctx: add an attachment; supersedes the same-label one (version + 1). NOT_FOUND for an
   * owner (song/arrangement/plan/item) outside the tenant; CONFLICT when `contentHash` was
   * taken down (D-65 AC5).
   */
  create(ctx: Ctx, input: AttachmentInput): Promise<Attachment>;
  /**
   * Tenant ctx: takedown — blocks the content hash (recorded even when nothing matches yet, so it
   * cannot be uploaded again) and disables all attachments with it; returns the count disabled.
   * Idempotent.
   */
  disableByHash(ctx: Ctx, contentHash: string, reason?: string | null): Promise<number>;
  /** Tenant ctx: whether the content hash was taken down. */
  isHashBlocked(ctx: Ctx, contentHash: string): Promise<boolean>;
  /** Tenant ctx: delete one version. */
  delete(ctx: Ctx, id: string): Promise<void>;
}
