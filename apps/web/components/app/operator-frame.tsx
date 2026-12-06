import type { ReactNode } from "react";
import { readableTextOn } from "@churchy/themes";
import { getT } from "@/i18n/server";
import { devRoutesHidden } from "@/lib/dev-routes";
import { buildOperatorNav } from "@/lib/operator-nav";
import { filterNav, type PermissionNavItem } from "@/lib/permissions/nav";
import { getActor, getRequestContext } from "@/server/session";
import { AppShell } from "./app-shell";

/** Churchy's own green: the operator frame carries the product, never a church's colour. */
const PRODUCT_GREEN = "#005f3f";

/**
 * Server half of the operator frame: the same app shell as Munkatér and the diocesan portal
 * (DESIGN.md), with Churchy itself as the context. It wraps the platform console
 * (`/platform/webhely-epito`) and the dev tools (`/fejlesztes/*`), so an operator moves between
 * them without the marketing header. The site builder only shows for who `can()` use it; the dev
 * tools only where the environment serves them (`devRoutesHidden()`). `devMarker` adds the quiet
 * "developer page" line above the content of a dev route.
 */
export async function OperatorFrame({
  children,
  devMarker = false,
}: {
  children: ReactNode;
  devMarker?: boolean;
}) {
  const [actor, ctx, op, shell, common] = await Promise.all([
    getActor(),
    getRequestContext(),
    getT("platform.operator"),
    getT("munkater.shell"),
    getT("common"),
  ]);
  const nav = buildOperatorNav(
    {
      siteBuilder: op("items.siteBuilder"),
      tenants: op("items.tenants"),
      outbox: op("items.outbox"),
      components: op("items.components"),
      media: op("items.media"),
      editor: op("items.editor"),
    },
    { devTools: !devRoutesHidden() },
  );
  const toItems = (list: readonly PermissionNavItem[]) =>
    list.map(({ id, label, href }) => ({ id, label, href }));
  const main = toItems(filterNav(nav.main, actor, ctx));
  const dev = toItems(nav.dev);
  const groups = [
    ...(main.length > 0 ? [{ id: "main", label: null, items: main }] : []),
    ...(dev.length > 0 ? [{ id: "dev", label: op("groups.dev"), items: dev }] : []),
  ];
  const all = groups.flatMap((g) => g.items);
  return (
    <AppShell
      app={{ name: op("app"), href: all[0]?.href ?? "/" }}
      church={{
        name: op("name"),
        monogram: op("monogram"),
        color: PRODUCT_GREEN,
        textColor: readableTextOn(PRODUCT_GREEN, "#ffffff", "#131a16"),
      }}
      skipLabel={common("skipToContent")}
      labels={{
        navigation: op("navigation"),
        openMenu: shell("openMenu"),
        closeMenu: shell("closeMenu"),
        tabs: shell("tabs"),
        printedOn: shell("printedOn"),
        viewSite: op("home"),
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
      tabs={all.slice(0, 4)}
      siteHref="/"
      // Developer tools in the demo are open to visitors; there is no session to end.
      showSignOut={actor.kind !== "anonymous"}
    >
      {devMarker ? (
        <p
          data-testid="dev-marker"
          className="mx-0 mt-0 mb-5 border-b border-border pb-3 text-fs-2 text-muted"
        >
          {op("devMarker")}
        </p>
      ) : null}
      {children}
    </AppShell>
  );
}
