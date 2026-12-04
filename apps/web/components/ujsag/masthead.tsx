import { Fragment, type ReactNode } from "react";
import { ChevronDownIcon, MenuIcon, cn, type NavItem } from "@churchy/ui";
import { ServiceRibbon } from "./ribbon";

/**
 * Újság masthead (theme B): the service ribbon, then the church's name as a heavy two-line lockup
 * (short name, then the descriptor line in the spot colour with the address), the navigation on a
 * 3 px ink rule. Menus are `<details>` disclosures, so the header works without JavaScript and
 * sets no state of its own. The ribbon is part of the header, so it is on every page.
 */
export async function BulletinHeader({
  brand,
  nav,
  extra,
  labels,
}: {
  brand: {
    name: string;
    descriptor: string;
    address?: string | null;
    href: string;
    logo?: ReactNode;
  };
  nav: NavItem[];
  extra?: ReactNode;
  labels: { navigation: string; menu: string; openMenu: string };
}) {
  return (
    <header className="relative z-40 bg-paper text-ink" data-testid="bulletin-header">
      <ServiceRibbon />
      <div className="border-b-[3px] border-ink">
        <div className="mx-auto flex w-full max-w-(--content-max) flex-wrap items-end justify-between gap-x-8 gap-y-3 px-(--gutter) pt-5 pb-3 lg:flex-nowrap lg:pt-7 lg:pb-4">
          <a
            href={brand.href}
            data-testid="site-brand"
            className="flex min-w-0 items-end gap-4 text-ink no-underline lg:max-w-[20rem] lg:shrink-0"
          >
            {brand.logo ? <span className="shrink-0 self-center">{brand.logo}</span> : null}
            <span className="grid min-w-0 gap-2.5" title={`${brand.name} ${brand.descriptor}`}>
              <span className="font-heading text-[clamp(2.25rem,1.35rem+3.9vw,4rem)] leading-[0.86] font-extrabold tracking-[-0.03em] [overflow-wrap:break-word]">
                {brand.name.split(/\s+/).length === 2
                  ? brand.name.split(/\s+/).map((word) => (
                      <span key={word} className="block">
                        {word}
                      </span>
                    ))
                  : brand.name}
              </span>
              <span className="text-fs-2 font-semibold text-spot-text sm:text-fs-4">
                {/* Lines break only between phrases: the descriptor and each address part stay whole. */}
                <span className="whitespace-nowrap">{brand.descriptor}</span>
                {brand.address ? (
                  <>
                    {" · "}
                    {brand.address.split(/(?<=,)\s+/).map((part, i) => (
                      <Fragment key={part}>
                        {i > 0 ? " " : null}
                        <span className="whitespace-nowrap">{part}</span>
                      </Fragment>
                    ))}
                  </>
                ) : null}
              </span>
            </span>
          </a>

          <nav aria-label={labels.navigation} className="contents">
            {/* Phones and tablets: one disclosure; the list opens under the masthead. */}
            <details className="group/menu self-start lg:hidden" data-testid="bulletin-menu">
              <summary
                role="button"
                aria-label={labels.openMenu}
                className="flex min-h-11 cursor-pointer list-none items-center gap-2 border-2 border-ink px-3 font-heading text-fs-3 font-bold text-ink [&::-webkit-details-marker]:hidden"
              >
                <MenuIcon className="size-5" />
                {labels.menu}
              </summary>
              <div className="absolute inset-x-0 top-full border-b-[3px] border-ink bg-paper px-(--gutter) pt-1 pb-5">
                <NavList items={nav} extra={extra} stacked />
              </div>
            </details>
            {/* From 1024 px: the items in a row. */}
            <div className="hidden min-w-0 lg:block">
              <NavList items={nav} extra={extra} />
            </div>
          </nav>
        </div>
      </div>
    </header>
  );
}

const itemClass =
  "flex min-h-11 items-center font-heading font-semibold whitespace-nowrap text-ink no-underline decoration-spot decoration-[3px] underline-offset-[0.4em] hover:underline aria-[current=page]:underline";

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
          ? "grid gap-0 divide-y-[1.5px] divide-ink text-fs-5 [&_a]:font-bold"
          : "flex flex-wrap items-end justify-end gap-x-5 text-[1rem]",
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
                className={cn(
                  "grid bg-paper pb-2",
                  stacked
                    ? "pl-4"
                    : "absolute top-full right-0 z-10 mt-2 min-w-60 border-[3px] border-ink px-4 py-2",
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
