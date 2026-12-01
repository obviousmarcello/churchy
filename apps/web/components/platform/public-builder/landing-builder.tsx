"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { IMPORT_STAGES, type ImportStage } from "@churchy/contracts";
import { cn } from "@churchy/ui";
import { useT } from "@/i18n/client";
import { INITIAL_PROGRESS, type ImportProgress } from "@/lib/setup/progress";

/**
 * Shares the live progress of the landing page's build between the start form and the hero
 * preview: idle, the preview shows a finished example draft; while a real build runs, each region
 * of the draft appears when the server reports its stage.
 */
interface State {
  readonly progress: ImportProgress;
  readonly running: boolean;
  readonly set: (progress: ImportProgress, running: boolean) => void;
}

const Context = createContext<State | null>(null);

export function LandingBuilderProvider({ children }: { children: ReactNode }) {
  const [progress, setProgress] = useState<ImportProgress>(INITIAL_PROGRESS);
  const [running, setRunning] = useState(false);
  const value = useMemo<State>(
    () => ({
      progress,
      running,
      set: (p, r) => {
        setProgress(p);
        setRunning(r);
      },
    }),
    [progress, running],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useLandingBuilder(): State {
  const state = useContext(Context);
  if (!state) throw new Error("LandingBuilderProvider is missing");
  return state;
}

const ROWS = ["sunday", "wednesday", "friday"] as const;

/** A grey placeholder bar standing in for content the build has not reached yet. */
function Pending({ className }: { className?: string }) {
  return <span className={cn("block h-2.5 rounded-sm bg-[#e3e7e5]", className)} />;
}

/**
 * The hero's demonstration: a miniature of the church site the import drafts, framed as a browser
 * window. Every region maps to one import stage (pages → header, serviceTimes → table, contacts →
 * address, theme → colours, preset → the denomination's own term, draft → ready). The content is a
 * fictitious congregation (the same one the demo import returns) and says so in its caption. The
 * miniature is decorative for assistive technology: the start form's live region announces the
 * real progress.
 */
export function HeroBuilder() {
  const t = useT("public.landing.preview");
  const { progress, running } = useLandingBuilder();
  const active = running || progress.completed.length > 0;
  const done: readonly ImportStage[] = active ? progress.completed : IMPORT_STAGES;
  const has = (stage: ImportStage) => done.includes(stage);
  const at = (stage: ImportStage) => running && progress.running === stage;
  const themed = has("theme");
  const preset = has("preset");
  const ready = has("draft");

  const region = (stage: ImportStage) =>
    cn(
      "rounded-sm outline-2 outline-offset-4 outline-transparent transition-[outline-color] duration-(--dur-2)",
      at(stage) && "outline-[#1f5a8c]/45",
    );

  return (
    <figure className="m-0 grid gap-3" data-testid="landing-preview">
      <div
        aria-hidden="true"
        className="overflow-hidden rounded-card bg-surface-raised shadow-raised ring-1 ring-border"
        data-running={running && !ready}
        data-done={ready}
        data-pieces={done.length}
      >
        {/* Window bar with the drafted address. */}
        <div className="flex items-center gap-3 border-b border-border bg-surface-sunken px-4 py-2.5">
          <span className="min-w-0 flex-1 truncate rounded-sm bg-surface-raised px-3 py-1 text-fs-1 text-muted">
            {t("address")}
          </span>
          <span
            className={cn(
              "shrink-0 rounded-(--radius-badge) px-2 py-0.5 text-fs-1 font-semibold",
              ready ? "bg-success-soft text-success" : "bg-surface-raised text-muted",
            )}
          >
            {ready ? t("ready") : t("building")}
          </span>
        </div>

        {/* The miniature site keeps its own light colours: it is a picture of a church's page. */}
        <div data-site-miniature="" className="bg-white text-[#1b2420] [color-scheme:light]">
          <div
            className={cn(
              "px-5 pt-5 pb-6 transition-colors duration-(--dur-3)",
              themed ? "bg-[#1f5a8c] text-white" : "bg-[#f1f3f2]",
              region("pages"),
            )}
          >
            {has("pages") ? (
              <>
                <div className="flex items-center justify-between gap-4 text-[0.8125rem]">
                  <span className="font-semibold">{t("churchName")}</span>
                  <span
                    className={cn(
                      "hidden gap-3 sm:flex",
                      themed ? "text-white/85" : "text-[#55605a]",
                    )}
                  >
                    <span>{preset ? t("nav.schedule") : t("scheduleBefore")}</span>
                    <span>{t("nav.news")}</span>
                    <span>{t("nav.contact")}</span>
                  </span>
                </div>
                <p className="mt-6 mb-0 text-[1.375rem] leading-tight font-bold tracking-[-0.01em]">
                  {t("churchName")}
                </p>
                <p
                  className={cn(
                    "mt-1 mb-0 text-[0.875rem]",
                    themed ? "text-white/85" : "text-[#55605a]",
                  )}
                >
                  {t("tagline")}
                </p>
              </>
            ) : (
              <div className="grid gap-3">
                <Pending className="w-2/5" />
                <Pending className="mt-5 h-4 w-3/5" />
                <Pending className="w-1/3" />
              </div>
            )}
          </div>

          <div className="grid gap-5 px-5 py-5 sm:grid-cols-[1.6fr_1fr]">
            <div className={region("serviceTimes")}>
              <p
                className={cn(
                  "m-0 mb-2 text-[0.9375rem] font-semibold",
                  themed ? "text-[#1f5a8c]" : "text-[#1b2420]",
                )}
              >
                {preset ? t("scheduleAfter") : t("scheduleBefore")}
              </p>
              <ul className="m-0 grid list-none p-0 text-[0.8125rem]">
                {ROWS.map((row) => (
                  <li
                    key={row}
                    className="grid grid-cols-[4.5rem_3rem_1fr] items-baseline gap-2 border-t border-[#e3e7e5] py-1.5"
                  >
                    {has("serviceTimes") ? (
                      <>
                        <span className="text-[#55605a]">{t(`rows.${row}.day`)}</span>
                        <span className="font-semibold tabular-nums">{t(`rows.${row}.time`)}</span>
                        <span className="truncate">{t(`rows.${row}.name`)}</span>
                      </>
                    ) : (
                      <>
                        <Pending />
                        <Pending />
                        <Pending className="w-3/4" />
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <div className={cn("text-[0.8125rem]", region("contacts"))}>
              {has("contacts") ? (
                <>
                  <p className="m-0 mb-1 font-semibold">{t("contactTitle")}</p>
                  <p className="m-0 text-[#55605a]">{t("contactAddress")}</p>
                  <p className="m-0 text-[#55605a] tabular-nums">{t("contactPhone")}</p>
                </>
              ) : (
                <div className="grid gap-2">
                  <Pending className="w-1/2" />
                  <Pending />
                  <Pending className="w-2/3" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <figcaption className="text-fs-2 text-muted">{t("caption")}</figcaption>
    </figure>
  );
}
