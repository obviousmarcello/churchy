import { WORKSPACE_ROLES } from "@churchy/contracts";
import { getT } from "@/i18n/server";
import type { DocsEnv } from "@/server/docs";

/** The role and team choices of the folder form, labelled in Hungarian. */
export async function folderFormOptions(env: DocsEnv) {
  const roleLabel = await getT("admin.users.wsRoles");
  return {
    roles: WORKSPACE_ROLES.map((value) => ({ value, label: roleLabel(value) })),
    teams: [...env.teams].map(([value, label]) => ({ value, label })),
  };
}

/** Categories of a file in the order of the upload form. */
export const DOC_CATEGORIES = ["policy", "job_description", "template", "other"] as const;
