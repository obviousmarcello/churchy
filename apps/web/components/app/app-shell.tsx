"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  AdminScope,
  CloseIcon,
  MenuIcon,
  SearchIcon,
  SkipLink,
  cn,
  pageTransitionTypes,
} from "@churchy/ui";
import { SignOutButton } from "@/components/sign-out-button";
import { CommandPalette } from "./command-palette";
import { PrintHeader } from "./print-header";
import "./print.css";

export interface AppShellItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  /** Which area the section belongs to; workspace items also carry `data-section`. */
  readonly area?: "workspace" | "admin" | "organization";
}

export interface AppShellGroup {
  readonly id: string;
  /** Group heading; `null` for the first, unheaded block (Ma, Naptár, Foglalás…). */
  readonly label: string | null;
  readonly items: readonly AppShellItem[];
}

export interface AppShellProps {
  /** The app's name (*Munkatér*) and its home. */
  app: { name: string; href: string };
  /** Whose workspace it is: the church's name, monogram and its own colour pair. */
  church: { name: string; monogram: string; color: string; textColor: string };
  skipLabel: string;
  labels: {
    navigation: string;
    openMenu: string;
    closeMenu: string;
    tabs: string;
    /** Print header: "Nyomtatva:" before the date. */
    printedOn: string;
    viewSite: string;
    signOut: string;
    search: {
      open: string;
      title: string;
      label: string;
      placeholder: string;
      empty: string;
      hint: string;
      close: string;
    };
  };
  groups: readonly AppShellGroup[];
  /** Up to four destinations for the phone bottom bar. */
  tabs: readonly AppShellItem[];
  /** Public site of the church; `null` when the context has none (the diocesan portal). */
  siteHref: string | null;
  /** Show *Kilépés* (default). Hidden where nobody is signed in, e.g. the demo's developer tools. */
  showSignOut?: boolean;
  children: ReactNode;
}

const HOME_HREFS = new Set(["/munkater", "/munkater/weboldal", "/egyhazmegye"]);

/** `/munkater/weboldal/hirek/uj` belongs to `/munkater/weboldal/hirek`; the two area homes only match themselves. */
function isCurrent(pathname: string, href: string): boolean {
  if (HOME_HREFS.has(href)) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

const itemClasses =
  "flex min-h-11 items-center rounded-control px-3 text-fs-3 text-text no-underline " +
  "transition-colors duration-(--dur-2) hover:bg-hover " +
  "aria-[current=page]:bg-primary-soft aria-[current=page]:font-semibold aria-[current=page]:text-primary";

/**
 * The shell of the merged signed-in app (Munkatér: workspace + website editing, spec §4.1).
 * From 1024 px a fixed sidebar holds the church, the jump-to search (⌘K) and every permitted
 * section in groups; below it a top bar opens the same sidebar as a drawer (Escape closes it and
 * returns the focus) and a bottom bar keeps the four most-used places one tap away. The church is
 * shown by its own name, monogram and colour; everything else is Churchy's product look. Items
 * carry `data-section` and `data-nav-item` with their section id.
 */
export function AppShell({
  app,
  church,
  skipLabel,
  labels,
  groups,
  tabs,
  siteHref,
  showSignOut = true,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const navId = useId();
  const navRef = useRef<HTMLElement>(null);

  // Keep the current place visible in a long sidebar (and in the drawer when it opens).
  useEffect(() => {
    navRef.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [pathname, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearching(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const churchMark = (
    <span
      aria-hidden="true"
      // The hairline keeps a dark tile (e.g. the diocese's ink one) visible on the dark sidebar.
      className="grid size-8 shrink-0 place-items-center rounded-control text-fs-2 font-bold ring-1 ring-border ring-inset"
      style={{ backgroundColor: church.color, color: church.textColor }}
    >
      {church.monogram}
    </span>
  );

  const searchButton = (className?: string) => (
    <button
      type="button"
      onClick={() => setSearching(true)}
      className={cn(
        "flex min-h-11 items-center gap-2 rounded-control border border-border bg-surface-raised px-3 text-fs-3 text-muted transition-colors duration-(--dur-2) hover:border-border-strong hover:text-text",
        className,
      )}
    >
      <SearchIcon size="sm" />
      <span className="flex-1 text-left">{labels.search.open}</span>
      <kbd className="hidden rounded-sm border border-border px-1.5 font-sans text-fs-1 text-muted lg:inline">
        ⌘K
      </kbd>
    </button>
  );

  return (
    <AdminScope data-scheme="auto" className="ws-print min-h-dvh bg-surface text-fs-3">
      <SkipLink href="#tartalom">{skipLabel}</SkipLink>

      {/* Phone and tablet: top bar with the church, search and the menu toggle. */}
      <header className="sticky top-0 z-40 flex min-h-14 items-center gap-2 border-b border-border bg-surface px-(--gutter) lg:hidden print:hidden">
        <Link
          href={app.href}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 no-underline"
        >
          {churchMark}
          <span className="min-w-0 truncate text-fs-3 font-semibold text-text">{church.name}</span>
        </Link>
        <button
          type="button"
          onClick={() => setSearching(true)}
          aria-label={labels.search.open}
          className="inline-flex size-11 items-center justify-center rounded-control text-muted hover:bg-hover hover:text-text"
        >
          <SearchIcon />
        </button>
        <button
          ref={toggleRef}
          type="button"
          aria-expanded={open}
          aria-controls={navId}
          aria-label={open ? labels.closeMenu : labels.openMenu}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex size-11 items-center justify-center rounded-control border border-border text-text hover:bg-hover"
        >
          {open ? <CloseIcon /> : <MenuIcon />}
        </button>
      </header>

      {open ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[56] bg-text/30 lg:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <div className="lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)] print:block">
        <nav
          ref={navRef}
          id={navId}
          aria-label={labels.navigation}
          data-testid="app-nav"
          // Following a link closes the drawer.
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) setOpen(false);
          }}
          className={cn(
            // Scroll padding keeps a scrolled-to item clear of the pinned head and foot.
            "scroll-pt-32 scroll-pb-32 flex-col gap-5 overflow-y-auto border-r border-border bg-surface-app px-3 [&>*]:shrink-0",
            "fixed inset-y-0 left-0 z-[57] w-[min(20rem,86vw)] shadow-overlay lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:w-auto lg:shadow-none",
            open ? "flex" : "hidden lg:flex",
            "print:hidden",
          )}
        >
          <div className="sticky top-0 z-10 -mx-3 grid gap-3 border-b border-border bg-surface-app px-4 pt-4 pb-3">
            <Link href={app.href} className="flex min-h-11 items-center gap-2.5 no-underline">
              {churchMark}
              <span className="grid min-w-0 leading-tight">
                {/* Long names get a deliberate two-line lockup, never a mid-word ellipsis. */}
                <span className="line-clamp-2 text-fs-3 font-semibold text-balance text-text">
                  {church.name}
                </span>
                <span className="text-fs-1 text-muted">{app.name}</span>
              </span>
            </Link>
            {searchButton("hidden lg:flex")}
          </div>

          <ul data-testid="app-sections" className="m-0 grid list-none gap-5 p-0">
            {groups.map((group) => (
              <li key={group.id}>
                <section aria-labelledby={group.label ? `${navId}-${group.id}` : undefined}>
                  {group.label ? (
                    <h2
                      id={`${navId}-${group.id}`}
                      className="m-0 px-3 pb-1 text-fs-1 font-semibold text-muted"
                    >
                      {group.label}
                    </h2>
                  ) : null}
                  <ul className="m-0 grid list-none gap-0.5 p-0">
                    {group.items.map((item) => (
                      <li key={item.id} data-section={item.id}>
                        <Link
                          href={item.href}
                          transitionTypes={pageTransitionTypes}
                          data-nav-item={item.id}
                          aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
                          className={itemClasses}
                        >
                          {item.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              </li>
            ))}
          </ul>

          <div className="sticky bottom-0 -mx-3 mt-auto grid gap-0.5 border-t border-border bg-surface-app px-3 pt-2 pb-4">
            {siteHref ? (
              <a href={siteHref} className={cn(itemClasses, "text-muted")}>
                {labels.viewSite}
              </a>
            ) : null}
            {showSignOut ? (
              <SignOutButton
                label={labels.signOut}
                className={cn(itemClasses, "w-full cursor-pointer gap-2 text-muted [&_svg]:size-4")}
              />
            ) : null}
          </div>
        </nav>

        <main
          id="tartalom"
          tabIndex={-1}
          className="ws-content min-w-0 px-(--gutter) pt-6 pb-28 focus:outline-none lg:px-10 lg:pt-10 lg:pb-16 print:p-0"
        >
          <PrintHeader church={church.name} app={app.name} printedOn={labels.printedOn} />
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>

      {/* Phone: the four most-used places stay one tap away. */}
      {tabs.length > 0 ? (
        <nav
          aria-label={labels.tabs}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
        >
          <ul
            className="m-0 grid list-none p-0"
            style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
          >
            {tabs.map((tab) => (
              <li key={tab.id}>
                <Link
                  href={tab.href}
                  transitionTypes={pageTransitionTypes}
                  aria-current={isCurrent(pathname, tab.href) ? "page" : undefined}
                  className="flex min-h-14 items-center justify-center px-1 text-center text-fs-2 leading-tight font-medium text-muted no-underline aria-[current=page]:font-semibold aria-[current=page]:text-primary aria-[current=page]:shadow-[inset_0_2px_0_var(--c-primary)]"
                >
                  {tab.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      <CommandPalette
        open={searching}
        onClose={() => setSearching(false)}
        groups={groups}
        labels={labels.search}
      />
    </AdminScope>
  );
}
