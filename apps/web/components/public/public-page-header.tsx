import type { ReactNode } from "react";
import { Breadcrumbs, PageHeader, type BreadcrumbItem } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { getSiteHref } from "@/server/site-base";
import { BoardPageTitle } from "@/components/tabla/board-header";
import { BulletinPageTitle } from "@/components/ujsag/page-title";
import { publicThemeStructure } from "@/server/public-theme";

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
  offset,
  "data-testid": testId,
}: {
  title: string;
  lead?: ReactNode;
  trail?: BreadcrumbItem[];
  meta?: ReactNode;
  actions?: ReactNode;
  id?: string;
  className?: string;
  /** Top padding step of the column on a board site (see `BoardPageTitle`). */
  offset?: "10" | "8" | "6";
  "data-testid"?: string;
}) {
  const [t, href, structure] = await Promise.all([
    getT("public.chrome"),
    getSiteHref(),
    publicThemeStructure(),
  ]);
  const crumbs = (
    <Breadcrumbs
      label={t("breadcrumbs")}
      items={[{ label: t("home"), href: href("/") }, ...linked(trail, href), { label: title }]}
      className="print:hidden"
    />
  );
  if (structure === "bulletin") {
    // Újság (theme B): a heavy headline on a 3 px rule.
    return (
      <BulletinPageTitle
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
  if (structure === "board") {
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
        {...(offset ? { offset } : {})}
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

/**
 * A page that renders its own breadcrumbs and `h1` (`children`) keeps them as they are, except on
 * a Tábla site, where the title continues the masthead's board: breadcrumbs, the one `h1` and an
 * optional lead and meta line. `offset` is the top padding of the column the page puts it in.
 */
export async function PublicTitle({
  title,
  trail = [],
  lead,
  meta,
  actions,
  id,
  offset,
  children,
}: {
  title: string;
  trail?: BreadcrumbItem[];
  lead?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  id?: string;
  offset?: "10" | "8" | "6";
  /** The default (other themes') title block. */
  children: ReactNode;
}) {
  if ((await publicThemeStructure()) === "default") return <>{children}</>;
  return (
    <PublicPageHeader
      title={title}
      trail={trail}
      {...(lead ? { lead } : {})}
      {...(meta ? { meta } : {})}
      {...(actions ? { actions } : {})}
      {...(id ? { id } : {})}
      {...(offset ? { offset } : {})}
    />
  );
}
