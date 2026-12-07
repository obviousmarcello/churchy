import { z } from "zod";
import type { Ctx } from "../ctx";
import { foldForSearch } from "../common";
import { IdSchema, IsoDateTimeSchema, TextSchema } from "../primitives";
import { WorkspaceRoleSchema } from "../roles";

/**
 * Who may open a folder (FR-507, D-79): everybody in the workspace, or the listed workspace
 * roles and the members of the listed teams. A folder nobody may open is never listed or
 * counted for the others: the server answers 404.
 */
export const DocFolderAccessSchema = z.object({
  /** Every workspace member (volunteers included) may read. */
  everyone: z.boolean(),
  roles: z.array(WorkspaceRoleSchema),
  teamIds: z.array(IdSchema),
});
export type DocFolderAccess = z.infer<typeof DocFolderAccessSchema>;

/** What a document is for: policies, job descriptions, templates (FR-507). */
export const DocCategorySchema = z.enum(["policy", "job_description", "template", "other"]);
export type DocCategory = z.infer<typeof DocCategorySchema>;

/**
 * `doc_folders`. A **restricted** folder holds staff documents (contracts, job-specific files,
 * D-75 AC1): only its access list reads it, not even the managers of the library; the files are
 * encrypted at rest and every download is audit-logged (BE part). Downloads of every folder are
 * logged.
 */
export const DocFolderSchema = z.object({
  id: IdSchema,
  tenantId: IdSchema,
  name: TextSchema,
  description: z.string().max(500),
  access: DocFolderAccessSchema,
  restricted: z.boolean(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type DocFolder = z.infer<typeof DocFolderSchema>;

export const DocFolderInputSchema = z.object({
  id: IdSchema.optional(),
  name: TextSchema,
  description: z.string().trim().max(500).default(""),
  access: DocFolderAccessSchema.default({ everyone: true, roles: [], teamIds: [] }),
  restricted: z.boolean().default(false),
});
export type DocFolderInput = z.input<typeof DocFolderInputSchema>;

/** `doc_files`: the metadata of a stored file (the bytes are a private `media` row). */
export const DocFileSchema = z.object({
  id: IdSchema,
  tenantId: IdSchema,
  folderId: IdSchema,
  title: TextSchema,
  category: DocCategorySchema,
  /** Private media row holding the file. */
  mediaId: IdSchema,
  filename: TextSchema,
  mimeType: z.string().regex(/^[a-z]+\/[a-z0-9.+-]+$/),
  bytes: z.number().int().nonnegative(),
  /** Extracted text of a PDF for the full-text search (empty for other files). */
  searchText: z.string().max(500_000),
  uploadedBy: IdSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type DocFile = z.infer<typeof DocFileSchema>;

export const DocFileInputSchema = z.object({
  folderId: IdSchema,
  title: TextSchema,
  category: DocCategorySchema.default("other"),
  mediaId: IdSchema,
  searchText: z.string().max(500_000).default(""),
});
export type DocFileInput = z.input<typeof DocFileInputSchema>;

export const DocFileUpdateSchema = z.object({
  title: TextSchema.optional(),
  category: DocCategorySchema.optional(),
  folderId: IdSchema.optional(),
});
export type DocFileUpdate = z.input<typeof DocFileUpdateSchema>;

/** One result of the full-text search. */
export interface DocSearchHit {
  readonly file: DocFile;
  /** Where the words were found; title matches rank first. */
  readonly matchedIn: "title" | "text";
  /** A short excerpt of the extracted text around the first match (null for title matches). */
  readonly snippet: string | null;
}

/**
 * Module `documents` — the internal documents library (*Belső dokumentumtár*, FR-507, D-79).
 *
 * Context rules: tenant ctx only (staff). Anonymous, organization and platform contexts read
 * nothing (empty lists, `null`) and cannot write. The repository does **not** know the actor's
 * roles: it returns the rows of the tenant and the server hides what `can("docs.folder.read")`
 * denies. Search therefore takes `folderIds`, the folders the actor may read, so text of a
 * folder the actor cannot open is never matched or returned.
 */
export interface DocumentsRepo {
  /** Folders of the tenant by Hungarian collation of the name. */
  listFolders(ctx: Ctx): Promise<DocFolder[]>;
  getFolder(ctx: Ctx, id: string): Promise<DocFolder | null>;
  /** Tenant ctx: create or update; NOT_FOUND for another tenant's id, CONFLICT on a duplicate name. */
  upsertFolder(ctx: Ctx, input: DocFolderInput): Promise<DocFolder>;
  /** Tenant ctx: CONFLICT while the folder holds files. */
  deleteFolder(ctx: Ctx, id: string): Promise<void>;

  /** Files by Hungarian collation of the title; `folderIds` limits to those folders. */
  listFiles(
    ctx: Ctx,
    filter?: { folderId?: string; folderIds?: readonly string[]; category?: DocCategory },
  ): Promise<DocFile[]>;
  getFile(ctx: Ctx, id: string): Promise<DocFile | null>;
  /**
   * Tenant ctx: record an uploaded file. NOT_FOUND for a folder or media row outside the tenant,
   * VALIDATION unless the media row is private.
   */
  createFile(ctx: Ctx, input: DocFileInput): Promise<DocFile>;
  updateFile(ctx: Ctx, id: string, patch: DocFileUpdate): Promise<DocFile>;
  /** Tenant ctx: deletes the metadata (the caller deletes the media row and the object). */
  deleteFile(ctx: Ctx, id: string): Promise<void>;
  /**
   * Accent- and case-insensitive search over titles and extracted text: every word must occur.
   * Only files of `folderIds` are searched (all folders when omitted). Title hits first.
   */
  search(ctx: Ctx, query: { text: string; folderIds?: readonly string[] }): Promise<DocSearchHit[]>;
}

/** Characters of extracted text shown around the first match. */
const SNIPPET_RADIUS = 70;

/**
 * An excerpt of `text` around the first occurrence of one of the folded `words` (both adapters
 * build the `DocSearchHit.snippet` with this one function). Null when no word occurs in `text`.
 */
export function docSearchSnippet(text: string, words: readonly string[]): string | null {
  const folded = foldForSearch(text);
  // Folding can change the length (it never does for the Latin letters used here, but keep the
  // offsets honest): only trust offsets when both strings are equally long.
  if (folded.length !== text.length) return text.slice(0, SNIPPET_RADIUS * 2).trim();
  const at = words
    .map((w) => folded.indexOf(w))
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)[0];
  if (at === undefined) return null;
  const start = Math.max(0, at - SNIPPET_RADIUS);
  const end = Math.min(text.length, at + SNIPPET_RADIUS);
  const body = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "… " : ""}${body}${end < text.length ? " …" : ""}`;
}
