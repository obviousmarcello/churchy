import { cache } from "react";
import { notFound } from "next/navigation";
import type { ModuleKey, WorkspaceModuleKey } from "@churchy/contracts";
import { moduleEnabled } from "@/lib/workspace/plan-tier";
import { getRequestEntitlements } from "@/server/entitlements";
import type { PolicyScope } from "@/server/policy";
import { getEnabledPublicModules, getPublicSite } from "@/server/public-seo";
import { getRequestContext } from "@/server/session";

/**
 * The one place that answers *is this module on for the request's church?* (D-25, D-87, SDD §5.5,
 * §20.1). A module is on when **both** hold:
 *
 * - the church's plan includes it (`entitlements()`: `modules` / `wsModules`), and
 * - the church has it switched on (website: the effective config; workspace: an explicit `false`
 *   in `siteConfig.workspaceModules` is off, music modules are off until switched on, and need
 *   their parent module).
 *
 * Navigation (`moduleNavGate()`), pages (`requireModule()`) and server actions (`withModule()` in
 * the `withPolicy` resource resolver) all ask here, so hiding and blocking cannot drift apart.
 * Modules gate on top of `can()`; they never replace it. Content of a module that is off is kept.
 */

export type AnyModuleKey = ModuleKey | WorkspaceModuleKey;

/** Which modules are on for the request's church. */
export interface ModuleState {
  /** Whether `key` (a website `ModuleKey` or a `ws.*` key) is on. */
  has(key: string): boolean;
}

const NOTHING_ON: ModuleState = { has: () => false };

/** The module state of the request's church (once per request); nothing is on without a church. */
export const getModuleState = cache(async (): Promise<ModuleState> => {
  const { tenantId } = await getRequestContext();
  if (tenantId === undefined) return NOTHING_ON;
  const [site, ent, website] = await Promise.all([
    getPublicSite(),
    getRequestEntitlements(),
    getEnabledPublicModules(),
  ]);
  if (site === null) return NOTHING_ON;
  const overrides = site.tenant.siteConfig.workspaceModules;
  return {
    has: (key) =>
      key.startsWith("ws.")
        ? moduleEnabled(ent, overrides, key as WorkspaceModuleKey)
        : website.has(key as ModuleKey),
  };
});

/** Whether the module is on for the request's church (switch **and** plan). */
export async function moduleOnFor(key: AnyModuleKey): Promise<boolean> {
  return (await getModuleState()).has(key);
}

/** 404 unless every named module is on: the nav hides it and the route must not work either. */
export async function requireModule(...keys: AnyModuleKey[]): Promise<void> {
  const state = await getModuleState();
  if (!keys.every((key) => state.has(key))) notFound();
}

/** `isModuleEnabled` of `filterNav()`: the same state the routes and actions use. */
export async function moduleNavGate(): Promise<(module: string) => boolean> {
  const state = await getModuleState();
  return (module) => state.has(module);
}

/**
 * Folds the module check into a `withPolicy` / `withPolicyRoute` resource resolver: with a module
 * off the resolver yields `null`, which the wrapper answers with a 404 (like `server/music/policy.ts`).
 * The module check runs before the inner resolver, so nothing is loaded for a module that is off.
 */
export function withModule<R, Args extends unknown[]>(
  keys: AnyModuleKey | readonly AnyModuleKey[],
  resolve: (scope: PolicyScope, ...args: Args) => R | null | Promise<R | null>,
): (scope: PolicyScope, ...args: Args) => Promise<R | null> {
  const required = typeof keys === "string" ? [keys] : keys;
  return async (scope, ...args) => {
    const state = await getModuleState();
    if (!required.every((key) => state.has(key))) return null;
    return resolve(scope, ...args);
  };
}

/** Resolver for actions whose resource is just the request's church (`{ tenantId }`). */
export const tenantIfModule = (keys: AnyModuleKey | readonly AnyModuleKey[]) =>
  withModule(keys, async (_scope: PolicyScope, ..._args: unknown[]) => {
    const { tenantId } = await getRequestContext();
    return tenantId === undefined ? null : { tenantId };
  });

/**
 * `hasEntitlement` of `filterNav()`: plan features by name (`publicSite`). Website editing hides
 * with the Munkatér-only plan; the routes 404 through `requireWebsiteEditing()` /
 * `canOpenAdminSection()`.
 */
export async function entitlementNavGate(): Promise<(entitlement: string) => boolean> {
  const ent = await getRequestEntitlements();
  return (entitlement) => entitlement !== "publicSite" || ent.publicSite;
}
