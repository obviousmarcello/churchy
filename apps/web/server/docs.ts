import { cache } from "react";
import { notFound } from "next/navigation";
import type { DocFile, DocFolder } from "@churchy/contracts";
import { can } from "@churchy/policy";
import { requireModule } from "@/server/modules";
import { getMemberEnv, type WorkspaceEnv } from "@/server/workspace";

/**
 * Server helpers of the internal documents library (*Belső dokumentumtár*, FR-507, D-79). Folders
 * and files are read through the `documents` repository; who may open a folder is decided by
 * `can("docs.folder.read")` on the folder's access list, so a folder the actor may not read is
 * not listed, not searched and answers 404.
 */

export interface DocsEnv extends WorkspaceEnv {
  /** Every folder of the church. */
  readonly folders: readonly DocFolder[];
  /** The folders the actor may read, by Hungarian collation of the name. */
  readonly readable: readonly DocFolder[];
  /** `docs.manage`: create folders, upload, delete. */
  readonly canManage: boolean;
  readonly teams: ReadonlyMap<string, string>;
}

/** The policy resource of a folder. */
export const folderResource = (tenantId: string, folder: DocFolder) => ({
  tenantId,
  folderId: folder.id,
  access: folder.access,
  restricted: folder.restricted,
});

export const getDocsEnv = cache(async (): Promise<DocsEnv> => {
  await requireModule("ws.docs");
  const env = await getMemberEnv();
  if (!can(env.actor, "docs.open", { tenantId: env.tenantId })) notFound();
  const [folders, teams] = await Promise.all([
    env.repos.documents.listFolders(env.ctx),
    env.repos.teams.list(env.ctx),
  ]);
  return {
    ...env,
    folders,
    readable: folders.filter((f) =>
      can(env.actor, "docs.folder.read", folderResource(env.tenantId, f)),
    ),
    canManage: can(env.actor, "docs.manage", { tenantId: env.tenantId }),
    teams: new Map(teams.map((t) => [t.id, t.name])),
  };
});

/** The folder if the actor may read it; anything else is a 404 (existence is not revealed). */
export function readableFolder(env: DocsEnv, id: string): DocFolder {
  const folder = env.readable.find((f) => f.id === id);
  if (folder === undefined) notFound();
  return folder;
}

/** A file of a readable folder, or 404. */
export async function readableFile(env: DocsEnv, id: string): Promise<DocFile> {
  const file = await env.repos.documents.getFile(env.ctx, id);
  if (file === null || !env.readable.some((f) => f.id === file.folderId)) notFound();
  return file;
}
