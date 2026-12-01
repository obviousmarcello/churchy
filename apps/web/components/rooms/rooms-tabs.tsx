"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface RoomsTab {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly count?: number;
}

const linkClass =
  "-mb-px inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-1 font-medium text-muted no-underline transition-colors duration-(--dur-2) hover:text-text aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-text";

/** Sub-navigation of the room booking section; the current page is marked with aria-current. */
export function RoomsTabs({ label, tabs }: { label: string; tabs: readonly RoomsTab[] }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label={label}
      data-testid="rooms-tabs"
      className="flex gap-6 overflow-x-auto border-b border-border"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          data-tab={tab.id}
          aria-current={pathname === tab.href ? "page" : undefined}
          className={linkClass}
        >
          {tab.label}
          {tab.count ? (
            <span className="rounded-(--radius-badge) bg-surface-sunken px-1.5 text-fs-2 text-muted tabular-nums">
              {tab.count}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
