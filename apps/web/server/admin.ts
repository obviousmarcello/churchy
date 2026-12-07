import { cache } from "react";
import { notFound } from "next/navigation";
import type { Ctx } from "@churchy/contracts";
import { buildAppNav, type AppArea } from "@/lib/app-nav";
import { filterNav, type PermissionNavItem } from "@/lib/permissions/nav";
import { getT } from "@/i18n/server";
import { getRequestEntitlements } from "@/server/entitlements";
import {
  entitlementNavGate,
  moduleNavGate,
  moduleOnFor,
  type AnyModuleKey,
} from "@/server/modules";
import { getActor, getRequestContext } from "@/server/session";

/**
 * Server helpers of the admin area (D-18). Visibility is decided by `can()` through `filterNav()`,
 * never by role checks.
 */

/** The admin sections the current actor may open, in `buildAppNav()` order. */
export const getAdminSections = cache(async (): Promise<readonly PermissionNavItem[]> => {
  const [actor, ctx, nav, isModuleEnabled, hasEntitlement] = await Promise.all([
    getActor(),
    getRequestContext(),
    getT("common.nav"),
    moduleNavGate(),
    entitlementNavGate(),
  ]);
  const area: AppArea = "admin";
  // Sections of a module that is off (switch or plan) are not listed (D-25); *Modulok* itself has
  // no module, so the editor can always switch them back on.
  return (
    filterNav(buildAppNav(nav), actor, { ...ctx, isModuleEnabled, hasEntitlement }).find(
      (i) => i.id === area,
    )?.children ?? []
  );
});

/** The `buildAppNav()` item of an admin section (its module and entitlement gates), if any. */
function itemOfSection(id: string): PermissionNavItem | undefined {
  // Section ids of the website-editing area are distinct from the workspace's (`adminRooms`).
  for (const area of buildAppNav((key) => key)) {
    const item = area.children?.find((c) => c.id === id);
    if (item !== undefined) return item;
  }
  return undefined;
}

/**
 * Whether the actor may open the admin section `id` (see `buildAppNav()`). A section whose module
 * is off is a 404 (the route must not work, not only be hidden); `can()` decides the rest.
 */
export async function canOpenAdminSection(id: string): Promise<boolean> {
  const item = itemOfSection(id);
  const moduleKey = item?.module as AnyModuleKey | undefined;
  if (moduleKey !== undefined && !(await moduleOnFor(moduleKey))) notFound();
  // Website editing of a church without a public site (Munkatér-only plan) is a 404, not a notice.
  if (item?.entitlement === "publicSite" && !(await getRequestEntitlements()).publicSite) {
    notFound();
  }
  return (await getAdminSections()).some((s) => s.id === id);
}

/**
 * Repository ctx of the current admin request: the church from the request and the acting user.
 * Reads that must not leak (drafts, requests) rely on the adapter treating anonymous ctx as public.
 */
export const getAdminCtx = cache(async (): Promise<Ctx> => {
  const [actor, context] = await Promise.all([getActor(), getRequestContext()]);
  const who: Ctx["actor"] =
    actor.kind === "tenant" || actor.kind === "org"
      ? { userId: actor.userId, personId: actor.personId }
      : { userId: null, personId: null };
  return context.orgId !== undefined
    ? { orgId: context.orgId, actor: who }
    : { tenantId: context.tenantId, actor: who };
});
