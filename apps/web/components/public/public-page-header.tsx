import type { ReactNode } from "react";
import { Breadcrumbs, PageHeader, type BreadcrumbItem } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { getSiteHref } from "@/server/site-base";
import { BoardPageTitle } from "@/components/tabla/board-header";
import { isBoardSite } from "@/server/public-theme";

/** Breadcrumb ancestors with their links resolved for the site's base path. */
function linked(trail: BreadcrumbItem[], href: (path: string) => string): BreadcrumbItem[] {
  return trail.map((item) => (item.href ? { ...item, href: href(item.href) } : item));
}

/**
 * Breadcrumbs from the home page, for public pages whose title block is rendered elsewhere (a
 * news post, an event): `trail` are the ancestors, `current` the page itself.
 */
export async function PublicBreadcrumbs({
  trail,
  current,
}: {
  trail: BreadcrumbItem[];
  current: string;
}) {
  const [t, href] = await Promise.all([getT("public.chrome"), getSiteHref()]);
  return (
    <Breadcrumbs
      label={t("breadcrumbs")}
      items={[{ label: t("home"), href: href("/") }, ...linked(trail, href), { label: current }]}
      className="print:hidden"
    />
  );
}

/**
 * Top of every public sub-page (UI-02): breadcrumbs from the home page (on phones only the parent,
 * as a back link), the one `h1` in the brand colour, an optional lead, meta line and actions.
 * `trail` lists the ancestors between the home page and this page.
 */
export async function PublicPageHeader({
  title,
  lead,
  trail = [],
  meta,
  actions,
  id,
  className,
  "data-testid": testId,
}: {
  title: string;
  lead?: ReactNode;
  trail?: BreadcrumbItem[];
  meta?: ReactNode;
  actions?: ReactNode;
  id?: string;
  className?: string;
  "data-testid"?: string;
}) {
  const [t, href, board] = await Promise.all([
    getT("public.chrome"),
    getSiteHref(),
    isBoardSite(),
  ]);
  const crumbs = (
    <Breadcrumbs
      label={t("breadcrumbs")}
      items={[{ label: t("home"), href: href("/") }, ...linked(trail, href), { label: title }]}
      className="print:hidden"
    />
  );
  if (board) {
    // Tábla (theme A): the title continues the masthead's board.
    return (
      <BoardPageTitle
        title={title}
        crumbs={crumbs}
        {...(lead ? { lead } : {})}
        {...(meta ? { meta } : {})}
        {...(actions ? { actions } : {})}
        {...(id ? { id } : {})}
        {...(testId ? { testId } : {})}
        {...(className ? { className } : {})}
      />
    );
  }
  return (
    <PageHeader
      variant="public"
      title={title}
      breadcrumbs={crumbs}
      {...(lead ? { description: lead } : {})}
      {...(meta ? { meta } : {})}
      {...(actions ? { actions } : {})}
      {...(id ? { id } : {})}
      {...(testId ? { "data-testid": testId } : {})}
      {...(className ? { className } : {})}
    />
  );
}
