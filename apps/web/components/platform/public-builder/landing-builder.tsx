"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { IMPORT_STAGES } from "@churchy/contracts";
import { Reveal } from "@churchy/ui";
import { Builder } from "@/components/setup/builder";
import { INITIAL_PROGRESS, type ImportProgress } from "@/lib/setup/progress";

/**
 * Shares the live progress of the landing page's build between the start form and the hero
 * animation: idle, the robots show the finished church; while a real build runs, one piece appears
 * per stage event the server sends.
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

export function HeroBuilder() {
  const { progress, running } = useLandingBuilder();
  const active = running || progress.completed.length > 0;
  return (
    <Reveal className="overflow-hidden rounded-overlay shadow-raised ring-1 ring-hairline">
      <Builder
        completed={active ? progress.completed : IMPORT_STAGES}
        running={running}
        className="block h-auto w-full"
      />
    </Reveal>
  );
}
