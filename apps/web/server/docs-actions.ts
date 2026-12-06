"use server";

import { redirect } from "next/navigation";
import { WORKSPACE_ROLES, DocCategorySchema, type DocFolderAccess } from "@churchy/contracts";
import { can } from "@churchy/policy";
import { getT } from "@/i18n/server";
import type { FormState } from "@/lib/admin/content-form";
import { isAllowedDocType, MAX_DOC_BYTES } from "@/lib/docs/files";
import { extractPdfText } from "@/server/docs-text";
import { folderResource } from "@/server/docs";
import { getRequestEntitlements } from "@/server/entitlements";
import { moduleOnFor, tenantIfModule } from "@/server/modules";
import { withPolicy, type PolicyScope } from "@/server/policy";
import { getRequestRepositories } from "@/server/repositories";
import { getRequestContext } from "@/server/session";

/**
 * Mutations of the internal documents library (FR-507, D-79). All need `docs.manage`; the ones
 * that touch a folder additionally need `docs.folder.read` for it, so a manager cannot change a
 * restricted staff folder they are not on the access list of (D-75 AC1): the answer is 404.
 *
 * Phase A: the uploaded bytes are validated and read for the search text but not stored; the media
 * row points to the placeholder object (see `app/munkater/dokumentumok/fajl/[id]/route.ts`).
 */

const GB = 1024 ** 3;

/** Resolver for actions on one folder: only a folder the actor may read is found. */
async function forFolder(scope: PolicyScope, folderId: string, ..._rest: unknown[]) {
  if (!(await moduleOnFor("ws.docs"))) return null;
  const repos = await getRequestRepositories();
  const folder = await repos.documents.getFolder(scope.ctx, folderId);
  const { tenantId } = await getRequestContext();
  if (folder === null || tenantId === undefined) return null;
  return can(scope.actor, "docs.folder.read", folderResource(tenantId, folder))
    ? { tenantId }
    : null;
}

const CONCEAL = { conceal: true } as const;

// ---------------------------------------------------------------------------------------------
// Folders
// ---------------------------------------------------------------------------------------------

/** `folderId` is "" for a new folder. */
export const saveFolder = withPolicy(
  "docs.manage",
  async (scope: PolicyScope, folderId: string, ..._rest: unknown[]) =>
    folderId === "" ? tenantIfModule("ws.docs")(scope) : forFolder(scope, folderId),
  async (
    scope,
    folderId: string,
    _previous: FormState,
    form: FormData,
  ): Promise<FormState | undefined> => {
    const t = await getT("munkater.docs.errors");
    const repos = await getRequestRepositories();
    const name = String(form.get("name") ?? "").trim();
    const description = String(form.get("description") ?? "").trim();
    const restricted = form.get("restricted") === "on";
    const audience = form.get("audience") === "selected" || restricted ? "selected" : "everyone";
    const roles = WORKSPACE_ROLES.filter((r) => form.getAll("roles").includes(r));
    const knownTeams = new Set((await repos.teams.list(scope.ctx)).map((x) => x.id));
    const teamIds = form
      .getAll("teamIds")
      .map(String)
      .filter((id) => knownTeams.has(id));
    const values = { name, description };
    const errors: Record<string, string> = {};
    if (name === "") errors["name"] = t("nameRequired");
    else if (name.length > 120) errors["name"] = t("nameTooLong");
    if (description.length > 500) errors["description"] = t("descriptionTooLong");
    if (audience === "selected" && roles.length === 0 && teamIds.length === 0) {
      errors["audience"] = restricted ? t("restrictedNeedsAudience") : t("audienceRequired");
    }
    if (Object.keys(errors).length > 0) return { status: "invalid", errors, values };

    const access: DocFolderAccess =
      audience === "everyone"
        ? { everyone: true, roles: [], teamIds: [] }
        : { everyone: false, roles, teamIds };
    let saved;
    try {
      saved = await repos.documents.upsertFolder(scope.ctx, {
        ...(folderId === "" ? {} : { id: folderId }),
        name,
        description,
        access,
        restricted,
      });
    } catch {
      return { status: "invalid", errors: { name: t("nameTaken") }, values };
    }
    redirect(`/munkater/dokumentumok/${saved.id}`);
  },
  CONCEAL,
);

export const deleteFolder = withPolicy(
  "docs.manage",
  forFolder,
  async (scope, folderId: string): Promise<"ok" | "conflict"> => {
    const repos = await getRequestRepositories();
    try {
      await repos.documents.deleteFolder(scope.ctx, folderId);
    } catch {
      return "conflict";
    }
    return "ok";
  },
  CONCEAL,
);

// ---------------------------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------------------------

export const uploadFile = withPolicy(
  "docs.manage",
  forFolder,
  async (
    scope,
    folderId: string,
    _previous: FormState,
    form: FormData,
  ): Promise<FormState | undefined> => {
    const t = await getT("munkater.docs.errors");
    const repos = await getRequestRepositories();
    const file = form.get("file");
    const category = DocCategorySchema.safeParse(form.get("category"));
    const typedTitle = String(form.get("title") ?? "").trim();
    const values = { title: typedTitle };
    const errors: Record<string, string> = {};
    if (!(file instanceof File) || file.size === 0) errors["file"] = t("fileRequired");
    else if (file.size > MAX_DOC_BYTES) errors["file"] = t("fileTooLarge");
    else if (!isAllowedDocType(file.name, file.type)) errors["file"] = t("fileType");
    if (!category.success) errors["category"] = t("categoryRequired");
    if (typedTitle.length > 160) errors["title"] = t("titleTooLong");
    if (Object.keys(errors).length > 0 || !(file instanceof File) || !category.success) {
      return { status: "invalid", errors, values };
    }

    // Quota (FR-306): the plan's storage allowance, `entitlements().storageGb`.
    const [usage, ent] = await Promise.all([
      repos.media.usage(scope.ctx),
      getRequestEntitlements(),
    ]);
    if (usage.bytes + file.size > ent.storageGb * GB) {
      return { status: "invalid", errors: { file: t("quota") }, values };
    }

    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    const searchText = isPdf ? await extractPdfText(new Uint8Array(await file.arrayBuffer())) : "";
    const title = typedTitle === "" ? file.name.replace(/\.[^.]+$/, "") : typedTitle;
    const media = await repos.media.create(scope.ctx, {
      kind: isPdf ? "pdf" : "other",
      filename: file.name,
      mimeType: isPdf ? "application/pdf" : file.type || "application/octet-stream",
      storageKey: "demo/minta-dokumentum.pdf",
      bytes: file.size,
      visibility: "private",
    });
    await repos.documents.createFile(scope.ctx, {
      folderId,
      title,
      category: category.data,
      mediaId: media.id,
      searchText,
    });
    redirect(`/munkater/dokumentumok/${folderId}?feltoltve=1`);
  },
  CONCEAL,
);

async function forFile(scope: PolicyScope, fileId: string, ..._rest: unknown[]) {
  const repos = await getRequestRepositories();
  const file = await repos.documents.getFile(scope.ctx, fileId);
  return file === null ? null : forFolder(scope, file.folderId);
}

export const deleteFile = withPolicy(
  "docs.manage",
  forFile,
  async (scope, fileId: string): Promise<"ok" | "conflict"> => {
    const repos = await getRequestRepositories();
    const file = await repos.documents.getFile(scope.ctx, fileId);
    if (file === null) return "conflict";
    await repos.documents.deleteFile(scope.ctx, fileId);
    await repos.media.delete(scope.ctx, file.mediaId);
    return "ok";
  },
  CONCEAL,
);
