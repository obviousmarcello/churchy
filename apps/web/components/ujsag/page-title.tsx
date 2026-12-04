import type { ReactNode } from "react";
import { cn } from "@churchy/ui";

/**
 * Title of a sub-page in Újság (theme B): breadcrumbs in mono, the page's `h1` as a heavy display
 * headline standing on a 3 px ink rule, then the lead and the meta line (mono) under the rule.
 * `offset` exists for parity with Tábla's title and is not needed here (nothing bleeds).
 */
export function BulletinPageTitle({
  title,
  lead,
  meta,
  actions,
  crumbs,
  id,
  className,
  testId,
  titleTestId,
  children,
}: {
  title: string;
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
  /** More content under the rule (the schedule's filters). */
  children?: ReactNode;
}) {
  return (
    <div data-testid={testId} data-bulletin-title="" className={cn("grid gap-3", className)}>
      {crumbs}
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b-[3px] border-ink pb-3">
        <h1
          id={id}
          data-testid={titleTestId}
          className="min-w-0 font-heading text-[clamp(2.5rem,1.4rem+4.6vw,4.5rem)] leading-[0.92] font-extrabold tracking-[-0.03em] text-balance [overflow-wrap:anywhere]"
        >
          {title}
        </h1>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {lead || meta ? (
        <div className="grid items-baseline gap-x-8 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          {lead ? (
            <div className="max-w-[60ch] text-fs-4 leading-snug text-muted">{lead}</div>
          ) : (
            <span />
          )}
          {meta ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[0.75rem] uppercase">
              {meta}
            </div>
          ) : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}
