import { z } from "zod";
import type { Ctx } from "../ctx";
import { IdSchema, IsoDateTimeSchema, RichTextSchema, TextSchema } from "../primitives";
import { WorkspaceRoleSchema, type WorkspaceRole } from "../roles";

/**
 * Internal notice board (*Belső hírek*, FR-508, D-80; module `ws.board`). Posts are internal data:
 * anonymous contexts get nothing. Who may *read* a post is the policy's job (`board.view` with the
 * post's `audience`), who may write and see the read report too (`board.manage`); the repository
 * only stores and counts. A DB adapter additionally enforces the audience in RLS.
 */

export const BoardPostStatusSchema = z.enum(["draft", "published", "archived"]);
export type BoardPostStatus = z.infer<typeof BoardPostStatusSchema>;

/** Who a post is for: everybody in the workspace, roles and/or teams (an empty audience reaches nobody). */
export const BoardAudienceSchema = z.object({
  everyone: z.boolean(),
  roles: z.array(WorkspaceRoleSchema),
  teamIds: z.array(IdSchema),
});
export type BoardAudience = z.infer<typeof BoardAudienceSchema>;

/** `board_posts` (SDD §8.2 style). The body is Tiptap JSON, rendered through the allow-list renderer. */
export const BoardPostSchema = z.object({
  id: IdSchema,
  tenantId: IdSchema,
  title: TextSchema,
  body: RichTextSchema,
  audience: BoardAudienceSchema,
  /** The people addressed must press *Elolvastam*; otherwise opening the post counts as read. */
  requiresConfirmation: z.boolean(),
  status: BoardPostStatusSchema,
  authorPersonId: IdSchema.nullable(),
  publishedAt: IsoDateTimeSchema.nullable(),
  archivedAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type BoardPost = z.infer<typeof BoardPostSchema>;

export const BoardPostInputSchema = z.object({
  id: IdSchema.optional(),
  title: TextSchema,
  body: RichTextSchema,
  audience: BoardAudienceSchema.default({ everyone: false, roles: [], teamIds: [] }),
  requiresConfirmation: z.boolean().default(false),
});
export type BoardPostInput = z.input<typeof BoardPostInputSchema>;

/** `board_receipts`: one per person and post. `confirmedAt` is set by *Elolvastam*. */
export const BoardReceiptSchema = z.object({
  tenantId: IdSchema,
  postId: IdSchema,
  personId: IdSchema,
  readAt: IsoDateTimeSchema,
  confirmedAt: IsoDateTimeSchema.nullable(),
});
export type BoardReceipt = z.infer<typeof BoardReceiptSchema>;

/** Whether the audience names anybody at all (publishing needs at least one audience). */
export function audienceIsEmpty(audience: BoardAudience): boolean {
  return !audience.everyone && audience.roles.length === 0 && audience.teamIds.length === 0;
}

/** The people a post reaches, resolved from workspace members and team memberships. */
export interface BoardRecipientSource {
  /** Active people with a login that has at least one workspace role. */
  readonly members: readonly { personId: string; wsRoles: readonly WorkspaceRole[] }[];
  /** `team_members` of the tenant. */
  readonly teamMembers: readonly { teamId: string; personId: string }[];
}

/**
 * The person ids a post is addressed to: everybody with a workspace role (`everyone`), people
 * holding one of the roles, and members of the teams. Sorted, no duplicates. Both adapters (push
 * on publish) and the read report (% read) use this one function.
 */
export function resolveBoardRecipients(
  audience: BoardAudience,
  source: BoardRecipientSource,
): string[] {
  const ids = new Set<string>();
  const workspaceMembers = new Set(source.members.map((m) => m.personId));
  if (audience.everyone) for (const id of workspaceMembers) ids.add(id);
  for (const m of source.members) {
    if (m.wsRoles.some((role) => audience.roles.includes(role))) ids.add(m.personId);
  }
  for (const tm of source.teamMembers) {
    if (audience.teamIds.includes(tm.teamId)) ids.add(tm.personId);
  }
  return [...ids].sort();
}

/**
 * Module `board` — notice-board posts and read receipts (D-80).
 *
 * Lifecycle: `draft` → `published` (push to the audience) → `archived`. Only drafts are deleted.
 * A post may be edited while it is a draft or published; its audience should only grow after
 * publishing (the new people do not get a second push).
 */
export interface BoardRepo {
  /** Tenant ctx: posts (anonymous: empty), newest `publishedAt ?? updatedAt` first, optionally by status. */
  list(ctx: Ctx, filter?: { statuses?: BoardPostStatus[] }): Promise<BoardPost[]>;
  /** One post by id (anonymous: null; another tenant's: null). */
  get(ctx: Ctx, id: string): Promise<BoardPost | null>;
  /**
   * Tenant ctx: create (as a draft, authored by the actor's person) or edit. NOT_FOUND for a team
   * outside the tenant; CONFLICT for an archived post.
   */
  upsert(ctx: Ctx, input: BoardPostInput): Promise<BoardPost>;
  /**
   * Tenant ctx: publish a draft now and push *Új belső hír* to the people addressed (not the author).
   * CONFLICT unless draft; VALIDATION when the audience reaches nobody.
   */
  publish(ctx: Ctx, id: string): Promise<BoardPost>;
  /** Tenant ctx: archive a published post (no longer on the board; receipts are kept). CONFLICT unless published. */
  archive(ctx: Ctx, id: string): Promise<BoardPost>;
  /** Tenant ctx: delete a draft. CONFLICT for a post that was published (archive it instead). */
  delete(ctx: Ctx, id: string): Promise<void>;
  /**
   * Tenant ctx: the actor's person has read the post (idempotent: the first `readAt` is kept);
   * `confirm: true` also sets `confirmedAt` (*Elolvastam*). FORBIDDEN without a person record;
   * CONFLICT unless the post is published or archived.
   */
  markRead(ctx: Ctx, id: string, options?: { confirm?: boolean }): Promise<BoardReceipt>;
  /** Tenant ctx: receipts of a post, or of one person across posts (anonymous: empty). */
  listReceipts(ctx: Ctx, filter: { postId?: string; personId?: string }): Promise<BoardReceipt[]>;
}
