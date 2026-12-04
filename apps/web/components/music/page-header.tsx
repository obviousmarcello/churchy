"use client";

import { createContext, use } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";

import { buttonVariants } from "@/components/music/ui/button";
import { cn } from "@/lib/music/utils";

/**
 * Set in the detail pane of `ListDetail` (`src/components/list-detail.tsx`):
 * the title and the root path of the list. A `PageHeader` there is the top
 * bar on small screens, with a back link to the list when it has no other,
 * and the title of the card on large screens.
 */
export const DetailPaneContext = createContext<{ title: string; rootHref: string | null } | null>(
  null,
);

export function PageHeader({
  title,
  details,
  back,
  actions,
  className,
}: {
  title: string;
  /** What the page shows, e.g. the song of a PDF file. Not a description of the page. */
  details?: React.ReactNode;
  /** With `onClick`, e.g. a page that keeps the open item in the query: the click can do the navigation itself. */
  back?: {
    href: string;
    label: string;
    onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  };
  actions?: React.ReactNode;
  /** E.g. `lg:hidden`: on the header itself, so it stays sticky. */
  className?: string;
}) {
  const pane = use(DetailPaneContext);
  // In a detail pane: back to the list, only on small screens (large screens show the list).
  // A page in a pane without a list (`PagePane`, rootHref null) has no such link.
  const listBack = !back && pane?.rootHref ? { href: pane.rootHref, label: pane.title } : null;
  const backLink = back ?? listBack;

  return (
    // On phones the header is the top bar of the app: it starts below the status bar of the installed app.
    <header
      className={cn(
        // The app page header (DESIGN.md): title, muted details, actions on the right. The
        // Munkatér shell owns the top bar and the padding, so this is neither sticky nor padded.
        "flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-4",
        pane && "lg:pt-2",
        className,
      )}
    >
      {/* Phones: the back link is an icon next to the title, so the sticky header stays low. */}
      <div className="min-w-0">
        {backLink && (
          <Link
            href={backLink.href}
            onClick={back?.onClick}
            className={buttonVariants({
              variant: "ghost",
              size: "sm",
              className: cn("-ml-2.5 mb-2", listBack && "lg:hidden"),
            })}
          >
            <ArrowLeftIcon />
            <span>{backLink.label}</span>
          </Link>
        )}
        <h1 className="m-0 min-w-0 text-[2rem] leading-tight font-bold tracking-[-0.02em] text-balance">
          {title}
        </h1>
        {details && <p className="mt-1 mb-0 text-fs-4 text-muted">{details}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
