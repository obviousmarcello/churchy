import type { ReactNode } from "react";
import { ChevronDownIcon, MenuIcon, cn, type NavItem } from "@churchy/ui";
import { TimeTile } from "./tiles";

/**
 * Tábla masthead (theme A): the church's name as a deliberate uppercase lockup on the board,
 * the navigation beside it, and (away from the home page, whose board already shows it) the next
 * service as a small time tile. Menus are `<details>` disclosures, so the header works without
 * JavaScript and sets no state of its own.
 */
export function BoardHeader({
  brand,
  nav,
  next,
  extra,
  labels,
}: {
  brand: { name: string; descriptor: string; href: string; logo?: ReactNode };
  nav: NavItem[];
  /** The next service, linked to the schedule; omitted on the home page. */
  next?: { href: string; caption: string; time: string; when: string } | null;
  extra?: ReactNode;
  labels: { navigation: string; menu: string; openMenu: string };
}) {
  return (
    <header data-board="" className="relative z-40" data-testid="board-header">
      <div className="mx-auto w-full max-w-(--content-max) px-(--gutter)">
        <div className="flex min-h-(--header-h) flex-wrap items-center gap-x-6 gap-y-2 border-b border-board-rail py-3 lg:flex-nowrap lg:py-4">
          <a
            href={brand.href}
            data-testid="site-brand"
            className="order-1 flex min-h-11 min-w-0 flex-1 lg:order-none items-center gap-3 text-board-text no-underline lg:flex-none"
          >
            {brand.logo ? <span className="shrink-0">{brand.logo}</span> : null}
            <span
              className="grid min-w-0 font-heading text-fs-4 leading-[1.05] font-bold tracking-[0.04em] uppercase lg:text-fs-5"
              title={`${brand.name} ${brand.descriptor}`}
            >
              <span className="truncate">{brand.name}</span>
              <span className="truncate">{brand.descriptor}</span>
            </span>
          </a>

          {next ? (
            <a
              href={next.href}
              data-testid="header-next-service"
              className="order-3 flex min-h-11 basis-full items-center gap-3 text-board-text no-underline lg:order-last lg:basis-auto lg:max-xl:hidden whitespace-nowrap"
            >
              <TimeTile time={next.time} size="sm" />
              <span className="flex flex-col font-heading leading-tight">
                <span className="text-fs-1 tracking-[0.06em] whitespace-nowrap text-board-muted uppercase lg:max-2xl:hidden">
                  {next.caption}
                </span>
                <span className="text-fs-2 font-semibold">{next.when}</span>
              </span>
            </a>
          ) : null}

          <nav aria-label={labels.navigation} className="contents">
            {/* Phones and tablets: one disclosure; the list opens under the bar, on the board. */}
            <details
              className="group/menu order-2 w-auto lg:hidden lg:order-none"
              data-testid="board-menu"
            >
              <summary
                role="button"
                aria-label={labels.openMenu}
                className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-button border border-board-rail px-3 font-heading text-fs-3 font-semibold text-board-text [&::-webkit-details-marker]:hidden"
              >
                <MenuIcon className="size-5" />
                {labels.menu}
              </summary>
              <div
                data-board=""
                className="absolute inset-x-0 top-full border-b border-board-rail px-(--gutter) pt-2 pb-5"
              >
                <NavList items={nav} extra={extra} stacked />
              </div>
            </details>
            {/* From 1024 px: the items in a row. */}
            <div className="hidden lg:ml-auto lg:block">
              <NavList items={nav} extra={extra} />
            </div>
          </nav>
        </div>
      </div>
    </header>
  );
}

const itemClass =
  "flex min-h-11 items-center font-heading font-semibold whitespace-nowrap text-board-text no-underline decoration-marker decoration-2 underline-offset-[0.45em] hover:underline aria-[current=page]:underline";

function NavList({
  items,
  extra,
  stacked = false,
}: {
  items: NavItem[];
  extra?: ReactNode;
  stacked?: boolean;
}) {
  return (
    <ul
      className={cn(
        stacked
          ? "grid gap-0 divide-y divide-board-rail text-fs-4"
          : "flex items-center gap-x-5 text-fs-3 xl:gap-x-6",
      )}
    >
      {items.map((item) =>
        item.children?.length ? (
          <li key={item.href + item.label} className={stacked ? undefined : "relative"}>
            <details className="group/sub">
              <summary
                role="button"
                aria-current={item.current ? "page" : undefined}
                className={cn(
                  itemClass,
                  "cursor-pointer list-none justify-between gap-1 [&::-webkit-details-marker]:hidden",
                )}
              >
                {item.label}
                <ChevronDownIcon className="size-4 shrink-0 transition-transform duration-(--dur-2) group-open/sub:rotate-180" />
              </summary>
              <ul
                data-board=""
                className={cn(
                  "grid pb-2",
                  stacked
                    ? "pl-4"
                    : "absolute top-full right-0 z-10 mt-2 min-w-60 border border-board-rail px-4 py-2 shadow-overlay",
                )}
              >
                {item.children.map((child) => (
                  <li key={child.href}>
                    <a
                      href={child.href}
                      aria-current={child.current ? "page" : undefined}
                      className={cn(itemClass, "font-medium")}
                    >
                      {child.label}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ) : (
          <li key={item.href + item.label}>
            <a
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              className={itemClass}
            >
              {item.label}
            </a>
          </li>
        ),
      )}
      {extra ? <li className={stacked ? "pt-3" : undefined}>{extra}</li> : null}
    </ul>
  );
}

const OFFSET = { "10": "-mt-10", "8": "-mt-8", "6": "-mt-6 lg:-mt-8" } as const;

/**
 * Title of a sub-page on the board: breadcrumbs, the page's `h1`, lead, meta and actions. It
 * continues the masthead's board to the window edges from inside the page's column.
 */
export function BoardPageTitle({
  title,
  lead,
  meta,
  actions,
  crumbs,
  id,
  className,
  testId,
  titleTestId,
  offset = "10",
  children,
}: {
  title: string;
  /** The top padding (Tailwind step) of the column the title sits in, which the board cancels. */
  offset?: "10" | "8" | "6";
  lead?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  crumbs?: ReactNode;
  id?: string;
  className?: string;
  testId?: string;
  /** Test id of the `h1`. */
  titleTestId?: string;
  /** More board content under the title (the schedule's week). */
  children?: ReactNode;
}) {
  return (
    <div
      data-board="bleed"
      data-testid={testId}
      className={cn(OFFSET[offset], "grid gap-3 pt-6 pb-9 lg:pt-8 lg:pb-11", className)}
    >
      {crumbs}
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="grid max-w-(--measure) min-w-0 gap-3">
          <h1
            id={id}
            data-testid={titleTestId}
            className="font-heading text-[clamp(2.25rem,1.55rem+2.6vw,3.5rem)] leading-[1.02] font-semibold text-balance"
          >
            {title}
          </h1>
          {lead ? (
            <div className="max-w-[60ch] font-body text-fs-4 leading-snug text-board-muted">
              {lead}
            </div>
          ) : null}
          {meta ? <div className="flex flex-wrap items-center gap-2">{meta}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}
