import type { ModuleKey, WorkspaceModuleKey } from "@churchy/contracts";
import { includesWorkspaceModule, type Entitlements } from "./entitlements";
import { WORKSPACE_MODULE_KEYS, websiteModuleRows } from "./modules";
import { moduleEnabled, musicParent } from "@/lib/workspace/plan-tier";

/**
 * Module state as the platform operator sees it (platform console, per church): in the plan or
 * not, switched on or off, the parent rule of the music modules and the effective state. Only
 * plan, switch and state: no content of a module is ever part of it.
 */
export interface OperatorModuleRow<K extends string> {
  readonly key: K;
  /** The plan includes the module (a module outside the plan is locked). */
  readonly entitled: boolean;
  /** The church's own switch (music modules: off until switched on). */
  readonly switchedOn: boolean;
  /** Music modules: the parent module the switch depends on; otherwise `null`. */
  readonly parent: K | null;
  /** The parent is effectively on (always true without a parent). */
  readonly parentOn: boolean;
  /** Entitled, switched on and its parent on: what the church's site and Munkatér really use. */
  readonly effective: boolean;
}

/** Website modules for the operator; `stored` is the effective module map of the church. */
export function operatorWebsiteRows(
  stored: Partial<Record<ModuleKey, boolean>>,
  ent: Entitlements,
): OperatorModuleRow<ModuleKey>[] {
  return websiteModuleRows(stored, ent).map((r) => ({
    key: r.key,
    entitled: r.entitled,
    switchedOn: r.enabled,
    parent: null,
    parentOn: true,
    effective: r.entitled && r.enabled,
  }));
}

/** Workspace modules for the operator, with the music parent rules (`moduleEnabled()`). */
export function operatorWorkspaceRows(
  ent: Entitlements,
  overrides: Partial<Record<WorkspaceModuleKey, boolean>> | undefined,
): OperatorModuleRow<WorkspaceModuleKey>[] {
  return WORKSPACE_MODULE_KEYS.map((key) => {
    const parent = musicParent(key);
    const isMusic = key.startsWith("ws.music.");
    return {
      key,
      entitled: includesWorkspaceModule(ent, key),
      switchedOn: isMusic ? overrides?.[key] === true : overrides?.[key] !== false,
      parent,
      parentOn: parent === null || moduleEnabled(ent, overrides, parent),
      effective: moduleEnabled(ent, overrides, key),
    };
  });
}
