import type { ImportStage } from "@churchy/contracts";
import { cn } from "@churchy/ui";

/** The stages that fill a region of the outline (fetched and draft show in the window bar). */
type RegionStage = Exclude<ImportStage, "fetched" | "draft">;

/**
 * The setup wizard's progress picture (D-34): an outline of the church's new site whose regions
 * fill in as the import completes each stage (pages → header, service times → schedule, contacts
 * → address, theme → colour, preset → terminology). Neutral blocks only, never invented content:
 * the real values are on the review step. Decorative: hidden from assistive technology, the live
 * progress text (ImportProgress) carries the information.
 */
export function Builder({
  completed,
  running,
  className,
}: {
  completed: readonly ImportStage[];
  /** An import is in progress. */
  running: boolean;
  className?: string;
}) {
  const on = (stage: ImportStage) => completed.includes(stage);
  const done = on("draft");
  const block = (stage: RegionStage, extra?: string) =>
    cn(
      "block rounded-sm transition-colors duration-(--dur-3)",
      on(stage) ? "bg-text/70" : "bg-border",
      extra,
    );
  return (
    <div
      aria-hidden="true"
      className={cn("overflow-hidden bg-surface-raised", className)}
      data-testid="setup-builder"
      data-running={running && !done}
      data-done={done}
      data-pieces={completed.length}
    >
      <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-sunken px-4 py-2.5">
        <span
          className={cn(
            "h-2.5 w-2/5 rounded-sm transition-colors duration-(--dur-3)",
            on("fetched") ? "bg-muted/60" : "bg-border",
          )}
        />
        <span
          className={cn(
            "size-2.5 rounded-full transition-colors duration-(--dur-3)",
            done ? "bg-success" : running ? "bg-primary" : "bg-border",
          )}
        />
      </div>
      <div
        className={cn(
          "grid gap-3 px-5 pt-5 pb-6 transition-colors duration-(--dur-3)",
          on("theme") ? "bg-primary-soft" : "bg-surface-sunken",
        )}
      >
        <span className={block("pages", "h-2.5 w-1/3")} data-piece="pages" data-on={on("pages")} />
        <span className={block("pages", "mt-3 h-4 w-3/5")} />
        <span className={block("preset", "h-2.5 w-2/5")} />
      </div>
      <div className="grid gap-5 px-5 py-5 sm:grid-cols-[1.6fr_1fr]">
        <div className="grid content-start gap-2.5">
          <span className={block("preset", "h-3 w-1/3")} />
          {[0, 1, 2].map((row) => (
            <span
              key={row}
              className="grid grid-cols-[3fr_2fr_5fr] gap-2 border-t border-border pt-2.5"
            >
              <span className={block("serviceTimes", "h-2.5")} />
              <span className={block("serviceTimes", "h-2.5")} />
              <span className={block("serviceTimes", "h-2.5")} />
            </span>
          ))}
        </div>
        <div className="grid content-start gap-2.5">
          <span className={block("contacts", "h-3 w-1/2")} />
          <span className={block("contacts", "h-2.5")} />
          <span className={block("contacts", "h-2.5 w-2/3")} />
        </div>
      </div>
    </div>
  );
}
