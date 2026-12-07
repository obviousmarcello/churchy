/**
 * DB adapter of module `documents` (`DocumentsRepo`, SDD §20.4, D-79): the internal documents
 * library. Internal only: anonymous, organization and platform contexts read nothing.
 *
 * Folder access: the repository does not know the actor's roles. The server decides with
 * `can("docs.folder.read")` and passes the readable folder ids, which are applied **in SQL**
 * (`folder_id = any(…)`) for `listFiles` and `search`, so the title and extracted text of a folder
 * the actor cannot open are never selected, matched or returned. An id list that is empty reads
 * nothing. The access list itself is stored in real columns (`access_everyone`, `access_roles`,
 * `access_team_ids`); an actor-aware RLS predicate on it is not built (see `packages/db/README.md`).
 *
 * Storage seam: this adapter persists metadata only. A file points at a private `media` row
 * (`media_id`; its `storage_key` is `t/<tenant_id>/…`) and copies its filename, type and size; the
 * bytes, signed download URLs, encryption at rest of restricted folders and the download log
 * (`audit_log`) are storage-layer / server work that is not built yet.
 *
 * Deleting a file removes the metadata only; the caller deletes the media row and the object (the
 * media row cannot be deleted while a file still references it).
 */
import {
  DocFileInputSchema,
  DocFileUpdateSchema,
  DocFolderInputSchema,
  conflict,
  docSearchSnippet,
  foldForSearch,
  huCollator,
  parseInput,
  validationError,
  type DocCategory,
  type DocFile,
  type DocFolder,
  type DocSearchHit,
  type DocumentsRepo,
} from "@churchy/contracts";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Tx } from "../client";
import { docFiles, docFolders, media } from "../schema";
import { asUuid, expectRow, isoInstant, requireUuid, type DbAdapterBase } from "./base";
import { isPgState, staffRead } from "./shared";

type FolderRow = typeof docFolders.$inferSelect;
type FileRow = typeof docFiles.$inferSelect;

function toFolder(row: FolderRow): DocFolder {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    description: row.description,
    access: {
      everyone: row.accessEveryone,
      roles: row.accessRoles as DocFolder["access"]["roles"], // pg enum generated from the contract
      teamIds: row.accessTeamIds,
    },
    restricted: row.restricted,
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

function toFile(row: FileRow): DocFile {
  return {
    id: row.id,
    tenantId: row.tenantId,
    folderId: row.folderId,
    title: row.title,
    category: row.category as DocCategory, // pg enum generated from the contract
    mediaId: row.mediaId,
    filename: row.filename,
    mimeType: row.mimeType,
    bytes: row.bytes,
    searchText: row.searchText,
    uploadedBy: row.uploadedBy,
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

/** The accent- and case-folded form of a column (`public.hu_unaccent` is immutable, so indexable). */
const folded = (column: unknown) => sql`lower(public.hu_unaccent(${column}))`;

/** `like` pattern matching `word` anywhere (`\`, `%` and `_` are literals). */
const containing = (word: string) => `%${word.replace(/[\\%_]/g, "\\$&")}%`;

/** The readable folder ids as uuids; ids that are not uuids cannot match a folder. */
function folderIdList(ids: readonly string[]): string[] {
  return ids.flatMap((id) => asUuid(id) ?? []);
}

export function dbDocuments(base: DbAdapterBase): DocumentsRepo {
  /** `NOT_FOUND` unless the folder belongs to the tenant. */
  const requireFolder = async (tx: Tx, tenantId: string, id: string): Promise<string> => {
    const uuid = requireUuid(id, "DocFolder");
    expectRow(
      await tx
        .select({ id: docFolders.id })
        .from(docFolders)
        .where(and(eq(docFolders.tenantId, tenantId), eq(docFolders.id, uuid))),
      "DocFolder",
      id,
    );
    return uuid;
  };

  return {
    listFolders(ctx) {
      return staffRead(base, ctx, [], async (tx, tenantId) =>
        (
          await tx
            .select()
            .from(docFolders)
            .where(eq(docFolders.tenantId, tenantId))
            .orderBy(asc(docFolders.name), asc(docFolders.id))
        ).map(toFolder),
      );
    },
    getFolder(ctx, id) {
      const uuid = asUuid(id);
      return staffRead(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const row = (
          await tx
            .select()
            .from(docFolders)
            .where(and(eq(docFolders.tenantId, tenantId), eq(docFolders.id, uuid)))
        )[0];
        return row === undefined ? null : toFolder(row);
      });
    },
    upsertFolder(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(DocFolderInputSchema, input);
        const uuid = id === undefined ? undefined : requireUuid(id, "DocFolder");
        // NOT_FOUND for a foreign id wins over the name check, like the mock.
        if (uuid !== undefined) await requireFolder(tx, tenantId, uuid);
        const duplicate = await tx
          .select({ id: docFolders.id })
          .from(docFolders)
          .where(
            and(
              eq(docFolders.tenantId, tenantId),
              sql`${folded(docFolders.name)} = ${foldForSearch(data.name)}`,
              uuid === undefined ? undefined : ne(docFolders.id, uuid),
            ),
          )
          .limit(1);
        if (duplicate.length > 0) {
          throw conflict("A folder with this name exists already", { field: "name" });
        }
        const values = {
          name: data.name,
          description: data.description,
          accessEveryone: data.access.everyone,
          accessRoles: data.access.roles,
          accessTeamIds: data.access.teamIds.map((teamId) => requireUuid(teamId, "Team")),
          restricted: data.restricted,
        };
        try {
          const rows =
            uuid === undefined
              ? await tx
                  .insert(docFolders)
                  .values({ ...values, tenantId })
                  .returning()
              : await tx
                  .update(docFolders)
                  .set({ ...values, updatedAt: sql`now()` })
                  .where(and(eq(docFolders.tenantId, tenantId), eq(docFolders.id, uuid)))
                  .returning();
          return toFolder(expectRow(rows, "DocFolder", id ?? "new"));
        } catch (error) {
          // two concurrent writers with the same name: the unique index on lower(name) decides
          if (isPgState(error, "23505")) {
            throw conflict("A folder with this name exists already", { field: "name" });
          }
          throw error;
        }
      });
    },
    deleteFolder(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = await requireFolder(tx, tenantId, id);
        const files = await tx
          .select({ id: docFiles.id })
          .from(docFiles)
          .where(and(eq(docFiles.tenantId, tenantId), eq(docFiles.folderId, uuid)))
          .limit(1);
        if (files.length > 0) throw conflict("The folder still holds files");
        try {
          await tx
            .delete(docFolders)
            .where(and(eq(docFolders.tenantId, tenantId), eq(docFolders.id, uuid)));
        } catch (error) {
          if (isPgState(error, "23503")) throw conflict("The folder still holds files");
          throw error;
        }
      });
    },

    listFiles(ctx, filter = {}) {
      const folderId = filter.folderId === undefined ? undefined : asUuid(filter.folderId);
      const folderIds = filter.folderIds === undefined ? undefined : folderIdList(filter.folderIds);
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        if (folderId === null || folderIds?.length === 0) return [];
        return (
          await tx
            .select()
            .from(docFiles)
            .where(
              and(
                eq(docFiles.tenantId, tenantId),
                folderId === undefined ? undefined : eq(docFiles.folderId, folderId),
                folderIds === undefined ? undefined : inArray(docFiles.folderId, folderIds),
                filter.category === undefined ? undefined : eq(docFiles.category, filter.category),
              ),
            )
            .orderBy(asc(docFiles.title), asc(docFiles.id))
        ).map(toFile);
      });
    },
    getFile(ctx, id) {
      const uuid = asUuid(id);
      return staffRead(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const row = (
          await tx
            .select()
            .from(docFiles)
            .where(and(eq(docFiles.tenantId, tenantId), eq(docFiles.id, uuid)))
        )[0];
        return row === undefined ? null : toFile(row);
      });
    },
    createFile(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(DocFileInputSchema, input);
        const folderId = await requireFolder(tx, tenantId, data.folderId);
        const mediaId = requireUuid(data.mediaId, "Media");
        const file = expectRow(
          await tx
            .select()
            .from(media)
            .where(and(eq(media.tenantId, tenantId), eq(media.id, mediaId))),
          "Media",
          data.mediaId,
        );
        if (file.visibility !== "private") {
          throw validationError([
            { path: ["mediaId"], message: "Internal documents must be private media" },
          ]);
        }
        const rows = await tx
          .insert(docFiles)
          .values({
            tenantId,
            folderId,
            title: data.title,
            category: data.category,
            mediaId,
            filename: file.filename,
            mimeType: file.mimeType,
            bytes: file.bytes,
            searchText: data.searchText,
            uploadedBy: asUuid(ctx.actor.userId),
          })
          .returning();
        return toFile(expectRow(rows, "DocFile", "new"));
      });
    },
    updateFile(ctx, id, patch) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, "DocFile");
        const where = and(eq(docFiles.tenantId, tenantId), eq(docFiles.id, uuid));
        expectRow(await tx.select({ id: docFiles.id }).from(docFiles).where(where), "DocFile", id);
        const data = parseInput(DocFileUpdateSchema, patch);
        const folderId =
          data.folderId === undefined
            ? undefined
            : await requireFolder(tx, tenantId, data.folderId);
        const rows = await tx
          .update(docFiles)
          .set({
            ...(data.title === undefined ? {} : { title: data.title }),
            ...(data.category === undefined ? {} : { category: data.category }),
            ...(folderId === undefined ? {} : { folderId }),
            updatedAt: sql`now()`,
          })
          .where(where)
          .returning();
        return toFile(expectRow(rows, "DocFile", id));
      });
    },
    deleteFile(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, "DocFile");
        const rows = await tx
          .delete(docFiles)
          .where(and(eq(docFiles.tenantId, tenantId), eq(docFiles.id, uuid)))
          .returning({ id: docFiles.id });
        expectRow(rows, "DocFile", id);
      });
    },

    search(ctx, query) {
      const words = foldForSearch(query.text).split(/\s+/).filter(Boolean);
      const folderIds = query.folderIds === undefined ? undefined : folderIdList(query.folderIds);
      return staffRead<DocSearchHit[]>(base, ctx, [], async (tx, tenantId) => {
        if (words.length === 0 || folderIds?.length === 0) return [];
        const rows = await tx
          .select()
          .from(docFiles)
          .where(
            and(
              eq(docFiles.tenantId, tenantId),
              folderIds === undefined ? undefined : inArray(docFiles.folderId, folderIds),
              // every word must occur in the title or the extracted text
              ...words.map(
                (w) =>
                  sql`(${folded(docFiles.title)} like ${containing(w)} or ${folded(docFiles.searchText)} like ${containing(w)})`,
              ),
            ),
          );
        const hits = rows.map((row): DocSearchHit => {
          const file = toFile(row);
          const title = foldForSearch(file.title);
          return words.every((w) => title.includes(w))
            ? { file, matchedIn: "title", snippet: null }
            : { file, matchedIn: "text", snippet: docSearchSnippet(file.searchText, words) };
        });
        return hits.sort(
          (a, b) =>
            Number(b.matchedIn === "title") - Number(a.matchedIn === "title") ||
            huCollator.compare(a.file.title, b.file.title),
        );
      });
    },
  };
}
