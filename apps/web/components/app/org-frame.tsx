import type { ReactNode } from "react";
import { readableTextOn } from "@churchy/themes";
import { monogramOf } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { getCurrentOrganization, getOrgSections } from "@/server/org-nav";
import { AppShell } from "./app-shell";

/**
 * Server half of the diocesan portal's shell: the same app shell as Munkatér (DESIGN.md), with the
 * diocese as the context instead of a church. Sections come from `getOrgSections()` (already
 * filtered by `can()`); the portal has one short, unheaded menu and no public site link of its own.
 */
export async function OrgFrame({ children }: { children: ReactNode }) {
  const [sections, org, shell, portal, nav, common] = await Promise.all([
    getOrgSections(),
    getCurrentOrganization(),
    getT("munkater.shell"),
    getT("portal.shell"),
    getT("common.nav"),
    getT("common"),
  ]);
  const items = sections.map(({ id, label, href }) => ({
    id,
    label,
    href,
    area: "organization" as const,
  }));
  // The diocese has no theme of its own: its tile uses the product ink.
  const name = org?.name ?? nav("organization");
  const color = "#131a16";
  return (
    <AppShell
      app={{ name: nav("organization"), href: "/egyhazmegye" }}
      church={{
        name,
        monogram: monogramOf(name),
        color,
        textColor: readableTextOn(color, "#ffffff", "#131a16"),
      }}
      skipLabel={common("skipToContent")}
      labels={{
        navigation: portal("navigation"),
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
      groups={[{ id: "main", label: null, items }]}
      tabs={items.slice(0, 4)}
      siteHref={null}
    >
      {children}
    </AppShell>
  );
}
