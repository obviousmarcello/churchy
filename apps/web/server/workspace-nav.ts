import { cache } from "react";
import type { WorkspaceModuleKey } from "@churchy/contracts";
import { buildAppNav } from "@/lib/app-nav";
import { filterNav, type PermissionNavItem } from "@/lib/permissions/nav";
import { getT } from "@/i18n/server";
import { moduleNavGate, moduleOnFor, requireModule } from "@/server/modules";
import { getWorkspaceEnv } from "@/server/workspace";

/**
 * Workspace navigation (D-53 AC1): the sections the actor may use (`filterNav()` → `can()`) and
 * whose module is on for the church (plan **and** switch, `server/modules.ts`).
 */

/** Whether the church's workspace has `key` on (plan and switch). */
export const isWorkspaceModuleOn = cache(async (key: WorkspaceModuleKey): Promise<boolean> =>
  moduleOnFor(key),
);

/** The workspace sections of the current actor, in `buildAppNav()` order (empty: no access). */
export const getWorkspaceSections = cache(async (): Promise<readonly PermissionNavItem[]> => {
  const [env, nav, isModuleEnabled] = await Promise.all([
    getWorkspaceEnv(),
    getT("common.nav"),
    moduleNavGate(),
  ]);
  if (env.me === null || env.tenant === null) return [];
  const items = filterNav(buildAppNav(nav), env.actor, { tenantId: env.tenantId, isModuleEnabled });
  return items.find((i) => i.id === "workspace")?.children ?? [];
});

/** 404 unless the workspace module is on (the nav hides it, the route must not work either). */
export async function requireWorkspaceModule(key: WorkspaceModuleKey): Promise<void> {
  await requireModule(key);
}
