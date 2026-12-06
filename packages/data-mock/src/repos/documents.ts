/** Mock repository: the internal documents library (FR-507, D-79). */
import type { DocFile, DocFolder, DocSearchHit, DocumentsRepo } from "@churchy/contracts";
import {
  DocFileInputSchema,
  DocFileUpdateSchema,
  DocFolderInputSchema,
  conflict,
  foldForSearch,
  huCollator,
  parseInput,
  validationError,
} from "@churchy/contracts";
import type { RepoDeps } from "./helpers";
import { own, removeWhere, save, staffTenant, writeTenant } from "./helpers";

/** Characters of extracted text shown around the first match. */
const SNIPPET_RADIUS = 70;

/** An excerpt of `text` around the first occurrence of one of the folded `words`. */
function snippetOf(text: string, words: readonly string[]): string | null {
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

export function mockDocuments({ store }: RepoDeps): DocumentsRepo {
  const d = () => store.data;
  const folders = (tenantId: string | null) =>
    tenantId === null ? [] : d().docFolders.filter((f) => f.tenantId === tenantId);

  return {
    async listFolders(ctx) {
      return folders(staffTenant(ctx)).sort((a, b) => huCollator.compare(a.name, b.name));
    },
    async getFolder(ctx, id) {
      return folders(staffTenant(ctx)).find((f) => f.id === id) ?? null;
    },
    async upsertFolder(ctx, input) {
      const tenantId = writeTenant(ctx);
      const { id, ...data } = parseInput(DocFolderInputSchema, input);
      const existing = id === undefined ? undefined : own(d().docFolders, tenantId, id, "DocFolder");
      if (
        folders(tenantId).some(
          (f) => f.id !== id && huCollator.compare(f.name, data.name) === 0,
        )
      ) {
        throw conflict("A folder with this name exists already", { field: "name" });
      }
      const stamp = store.nowIso();
      const row: DocFolder = {
        ...data,
        id: existing?.id ?? store.nextId("docf"),
        tenantId,
        createdAt: existing?.createdAt ?? stamp,
        updatedAt: stamp,
      };
      return save(d().docFolders, row);
    },
    async deleteFolder(ctx, id) {
      const tenantId = writeTenant(ctx);
      own(d().docFolders, tenantId, id, "DocFolder");
      if (d().docFiles.some((f) => f.folderId === id)) {
        throw conflict("The folder still holds files");
      }
      removeWhere(d().docFolders, (f) => f.id === id);
    },

    async listFiles(ctx, filter = {}) {
      const tenantId = staffTenant(ctx);
      if (tenantId === null) return [];
      return d()
        .docFiles.filter(
          (f) =>
            f.tenantId === tenantId &&
            (filter.folderId === undefined || f.folderId === filter.folderId) &&
            (filter.folderIds === undefined || filter.folderIds.includes(f.folderId)) &&
            (filter.category === undefined || f.category === filter.category),
        )
        .sort((a, b) => huCollator.compare(a.title, b.title));
    },
    async getFile(ctx, id) {
      const tenantId = staffTenant(ctx);
      return tenantId === null
        ? null
        : (d().docFiles.find((f) => f.id === id && f.tenantId === tenantId) ?? null);
    },
    async createFile(ctx, input) {
      const tenantId = writeTenant(ctx);
      const data = parseInput(DocFileInputSchema, input);
      own(d().docFolders, tenantId, data.folderId, "DocFolder");
      const media = own(d().media, tenantId, data.mediaId, "Media");
      if (media.visibility !== "private") {
        throw validationError([
          { path: ["mediaId"], message: "Internal documents must be private media" },
        ]);
      }
      const stamp = store.nowIso();
      const row: DocFile = {
        ...data,
        id: store.nextId("docfile"),
        tenantId,
        filename: media.filename,
        mimeType: media.mimeType,
        bytes: media.bytes,
        uploadedBy: ctx.actor.userId,
        createdAt: stamp,
        updatedAt: stamp,
      };
      d().docFiles.push(row);
      return row;
    },
    async updateFile(ctx, id, patch) {
      const tenantId = writeTenant(ctx);
      const row = own(d().docFiles, tenantId, id, "DocFile");
      const data = parseInput(DocFileUpdateSchema, patch);
      if (data.folderId !== undefined) own(d().docFolders, tenantId, data.folderId, "DocFolder");
      const defined = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
      return save(d().docFiles, { ...row, ...defined, updatedAt: store.nowIso() });
    },
    async deleteFile(ctx, id) {
      const tenantId = writeTenant(ctx);
      own(d().docFiles, tenantId, id, "DocFile");
      removeWhere(d().docFiles, (f) => f.id === id);
    },

    async search(ctx, query) {
      const tenantId = staffTenant(ctx);
      if (tenantId === null) return [];
      const words = foldForSearch(query.text).split(/\s+/).filter(Boolean);
      if (words.length === 0) return [];
      const hits: DocSearchHit[] = [];
      for (const file of d().docFiles) {
        if (file.tenantId !== tenantId) continue;
        if (query.folderIds !== undefined && !query.folderIds.includes(file.folderId)) continue;
        const title = foldForSearch(file.title);
        const text = foldForSearch(file.searchText);
        const inTitle = words.every((w) => title.includes(w));
        const inAny = words.every((w) => title.includes(w) || text.includes(w));
        if (!inAny) continue;
        hits.push(
          inTitle
            ? { file, matchedIn: "title", snippet: null }
            : { file, matchedIn: "text", snippet: snippetOf(file.searchText, words) },
        );
      }
      return hits.sort(
        (a, b) =>
          Number(b.matchedIn === "title") - Number(a.matchedIn === "title") ||
          huCollator.compare(a.file.title, b.file.title),
      );
    },
  };
}

