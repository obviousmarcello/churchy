import type { ReactNode } from "react";
import { readableTextOn } from "@churchy/themes";
import { monogramOf } from "@churchy/ui";
import { buildAppNav } from "@/lib/app-nav";
import { appNavTabs, groupAppNav, type AppNavItem } from "@/lib/app-shell-nav";
import { filterNav } from "@/lib/permissions/nav";
import { getT } from "@/i18n/server";
import { getAdminSections } from "@/server/admin";
import { getRequestEntitlements } from "@/server/entitlements";
import { getActor, getRequestContext } from "@/server/session";
import { getSiteConfig } from "@/server/site-config";
import { demoSiteBaseOf } from "@/server/site-base";
import { getWorkspaceSections } from "@/server/workspace-nav";
import { AppShell } from "./app-shell";

/**
 * Server half of the merged app shell (Munkatér, spec §4.1): gathers the workspace sections and
 * the website-editing sections the actor may open (both already filtered by `can()` and module
 * switches), the church's name and colour, and hands them to `AppShell`. Used by the `/munkater`
 * layout, so the workspace and the website editing are one app with one menu.
 */
export async function AppFrame({ children }: { children: ReactNode }) {
  const [workspace, admin, site, context, actor, shell, nav, common, ent] = await Promise.all([
    getWorkspaceSections(),
    getAdminSections(),
    getSiteConfig(),
    getRequestContext(),
    getActor(),
    getT("munkater.shell"),
    getT("common.nav"),
    getT("common"),
    getRequestEntitlements(),
  ]);

  const portal = filterNav(buildAppNav(nav), actor, context).find((a) => a.id === "organization");
  const items: AppNavItem[] = [
    ...workspace.map(({ id, label, href }) => ({
      id,
      // The workspace's *Termek* is the booking; the admin's *Termek* is the room setup.
      label: id === "rooms" ? shell("roomsBooking") : label,
      href,
      area: "workspace" as const,
    })),
    ...(admin.length > 0 && ent.publicSite
      ? [
          {
            id: "adminHome",
            label: shell("websiteHome"),
            href: "/munkater/weboldal",
            area: "admin" as const,
          },
        ]
      : []),
    ...admin.map(({ id, label, href }) => ({ id, label, href, area: "admin" as const })),
    // The diocesan portal is its own area; people who may open it reach it from here.
    ...(portal
      ? [{ id: "orgPortal", label: portal.label, href: portal.href, area: "organization" as const }]
      : []),
  ];
  const groupLabel = (id: string) =>
    id === "main"
      ? null
      : shell(`groups.${id as "music" | "people" | "hr" | "website" | "settings" | "other"}`);
  const groups = groupAppNav(items).map((g) => ({ ...g, label: groupLabel(g.id) }));

  const color = site.theme.colors.primary;
  const home = workspace.length > 0 ? "/munkater" : "/munkater/weboldal";

  return (
    <AppShell
      app={{ name: nav("workspace"), href: home }}
      church={{
        name: site.name,
        monogram: monogramOf(site.name),
        color,
        textColor: readableTextOn(color, "#ffffff", "#131a16"),
      }}
      skipLabel={common("skipToContent")}
      labels={{
        navigation: shell("navigation"),
        openMenu: shell("openMenu"),
        closeMenu: shell("closeMenu"),
        tabs: shell("tabs"),
        printedOn: shell("printedOn"),
        viewSite: shell("viewSite"),
        signOut: common("signOut"),
        search: {
          open: shell("search.open"),
          title: shell("search.title"),
          label: shell("search.label"),
          placeholder: shell("search.placeholder"),
          empty: shell("search.empty"),
          hint: shell("search.hint"),
          close: shell("search.close"),
        },
      }}
      groups={groups}
      // Bottom-bar labels must fit one line on a phone.
      tabs={appNavTabs(items).map((tab) =>
        tab.id === "hr" ? { ...tab, label: shell("tabHr") } : tab,
      )}
      // The church's public site: `/demo/<slug>` in the demo, its own host in production.
      siteHref={ent.publicSite ? demoSiteBaseOf(context.tenantId) || "/" : null}
    >
      {children}
    </AppShell>
  );
}
