/**
 * Internal documents library (`doc_folders`, `doc_files`; SDD §20.4, D-79) and internal notice
 * board (`board_posts`, `board_receipts`; SDD §20 *Internal notice board*, D-80).
 *
 * Audiences (who may open a folder / read a post) are real columns, not a jsonb blob, so a later
 * RLS policy can match them against the actor: `*_everyone`, `*_roles` (workspace roles) and
 * `*_team_ids`. The repositories do not know the actor's roles (the policy `can()` decides in the
 * server); today only `tenant_isolation` applies in SQL, see `packages/db/README.md`.
 */
import type { RichText } from "@churchy/contracts";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  emptyArray,
  huText,
  idColumn,
  sameTenantFk,
  tenantIndexes,
  timestamps,
  timestamptz,
} from "./columns";
import { boardPostStatus, docCategory, workspaceRole } from "./enums";
import { people } from "./people";
import { profiles, tenantId } from "./platform";
import { media } from "./website";

export const docFolders = pgTable(
  "doc_folders",
  {
    id: idColumn(),
    tenantId: tenantId(),
    name: huText().notNull(),
    description: text().notNull().default(""),
    accessEveryone: boolean().notNull().default(true),
    accessRoles: workspaceRole().array().notNull().default(emptyArray),
    accessTeamIds: uuid().array().notNull().default(emptyArray),
    /** Staff documents: only the access list reads them (D-75 AC1); encrypted at rest later (BE). */
    restricted: boolean().notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    ...tenantIndexes("doc_folders", t),
    uniqueIndex("doc_folders_tenant_id_name_key").on(t.tenantId, sql`lower(${t.name})`),
  ],
).enableRLS();

/** The metadata of a stored file; the bytes are a private `media` row (the storage seam). */
export const docFiles = pgTable(
  "doc_files",
  {
    id: idColumn(),
    tenantId: tenantId(),
    folderId: uuid().notNull(),
    title: huText().notNull(),
    category: docCategory().notNull().default("other"),
    mediaId: uuid().notNull(),
    filename: text().notNull(),
    mimeType: text().notNull(),
    bytes: integer().notNull(),
    /** Extracted PDF text for the full-text search (accent- and case-insensitive). */
    searchText: text().notNull().default(""),
    uploadedBy: uuid().references(() => profiles.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [
    ...tenantIndexes("doc_files", t),
    index("doc_files_folder_id_idx").on(t.folderId),
    index("doc_files_media_id_idx").on(t.mediaId),
    sameTenantFk("doc_files_folder_id_fkey", t.tenantId, t.folderId, docFolders),
    sameTenantFk("doc_files_media_id_fkey", t.tenantId, t.mediaId, media),
    check("doc_files_bytes_check", sql`${t.bytes} >= 0`),
  ],
).enableRLS();

export const boardPosts = pgTable(
  "board_posts",
  {
    id: idColumn(),
    tenantId: tenantId(),
    title: huText().notNull(),
    body: jsonb().$type<RichText>().notNull(),
    audienceEveryone: boolean().notNull().default(false),
    audienceRoles: workspaceRole().array().notNull().default(emptyArray),
    audienceTeamIds: uuid().array().notNull().default(emptyArray),
    requiresConfirmation: boolean().notNull().default(false),
    status: boardPostStatus().notNull().default("draft"),
    /** Detached (set null) when the person is deleted; the post stays. */
    authorPersonId: uuid(),
    publishedAt: timestamptz(),
    archivedAt: timestamptz(),
    ...timestamps(),
  },
  (t) => [
    ...tenantIndexes("board_posts", t),
    index("board_posts_tenant_id_status_idx").on(t.tenantId, t.status),
    sameTenantFk("board_posts_author_person_id_fkey", t.tenantId, t.authorPersonId, people),
    check("board_posts_status_check", sql`(${t.status} = 'draft') = (${t.publishedAt} is null)`),
  ],
).enableRLS();

/** One receipt per person and post; `confirmed_at` is the *Elolvastam* button. */
export const boardReceipts = pgTable(
  "board_receipts",
  {
    tenantId: tenantId(),
    postId: uuid().notNull(),
    personId: uuid().notNull(),
    readAt: timestamptz().notNull().defaultNow(),
    confirmedAt: timestamptz(),
  },
  (t) => [
    primaryKey({ columns: [t.postId, t.personId] }),
    ...tenantIndexes("board_receipts", t),
    index("board_receipts_person_id_idx").on(t.personId),
    sameTenantFk("board_receipts_post_id_fkey", t.tenantId, t.postId, boardPosts, "cascade"),
    sameTenantFk("board_receipts_person_id_fkey", t.tenantId, t.personId, people, "cascade"),
  ],
).enableRLS();
