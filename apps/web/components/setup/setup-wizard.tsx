"use client";

import { useEffect, useRef, useState } from "react";
import { IMPORT_STAGES, parseImportUrl, type ImportResult } from "@churchy/contracts";
import { Alert, Button, Fieldset, Input, Radio, cn } from "@churchy/ui";
import { useT } from "@/i18n/client";
import { draftFromResult, type SetupDraft } from "@/lib/setup/draft";
import { pruneInvites, type Invite, type SetupSettings } from "@/lib/setup/invites";
import { parseExternalSiteUrl } from "@/lib/public-site-redirect";
import {
  DEFAULT_SETUP_MODE,
  DEFAULT_SETUP_PLAN,
  defaultSelection,
  setupEntitlements,
  setupPlanKey,
  type ModuleSelection,
  type SetupMode,
} from "@/lib/setup/modules";
import {
  INITIAL_PROGRESS,
  reduceProgress,
  streamImport,
  type ImportProgress as Progress,
} from "@/lib/setup/progress";
import { Builder } from "./builder";
import { DoneStep } from "./done-step";
import { ImportProgress } from "./import-progress";
import { InviteStep } from "./invite-step";
import { ModulesStep } from "./modules-step";
import { ReviewStep } from "./review-step";

const STEPS = ["site", "review", "modules", "invites", "done"] as const;
type Step = (typeof STEPS)[number];

/** Route that streams the import job (`GET ?url=`); the seam towards the server's `ImportJob`. */
const IMPORT_ENDPOINT = "/uj-egyhaz/import";

type Phase =
  | { kind: "idle" }
  | { kind: "running"; progress: Progress }
  | { kind: "ready"; progress: Progress; result: ImportResult }
  | { kind: "failed"; reason: "invalid_url" | "unreachable" };

/**
 * First-setup wizard (D-34): paste the old website's address, watch the import, review the draft
 * site, choose workspace modules, invite people, finish with a checklist. Everything the owner
 * edits lives in this component's state until a later phase stores it; the import itself is the
 * server's `ImportJob` (mock today) streamed over `IMPORT_ENDPOINT`.
 */
export function SetupWizard({
  initialAddress = "",
  exampleSiteHref,
}: {
  /** An address from the landing page: filled in, and the import starts as soon as it is shown. */
  initialAddress?: string;
  /** A finished example site, linked from the last step (*Weboldal megtekintése*). */
  exampleSiteHref?: string;
} = {}) {
  const t = useT("admin.setup");
  const [step, setStep] = useState<Step>("site");
  const [address, setAddress] = useState(initialAddress);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [draft, setDraft] = useState<SetupDraft | null>(null);
  // The first choice: a full website with the workspace, or only the workspace (own website kept).
  const [mode, setMode] = useState<SetupMode>(DEFAULT_SETUP_MODE);
  const [externalUrl, setExternalUrl] = useState("");
  const [externalUrlError, setExternalUrlError] = useState<string | undefined>(undefined);
  const plan = DEFAULT_SETUP_PLAN;
  const [modules, setModules] = useState<ModuleSelection>(() =>
    defaultSelection(setupEntitlements(plan)),
  );
  const [invites, setInvites] = useState<Invite[]>([]);
  const [settings, setSettings] = useState<SetupSettings>({
    notifyEmail: "",
    comingSoon: true,
    weeklyReminder: true,
  });
  const abort = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const readyBox = useRef<HTMLParagraphElement>(null);

  useEffect(() => () => abort.current?.abort(), []);
  // Started from the landing page: the import runs at once (once, even in strict mode).
  const autoStarted = useRef(false);
  useEffect(() => {
    if (initialAddress !== "" && !autoStarted.current) {
      autoStarted.current = true;
      void start();
    }
    // `start` reads `address`, which is `initialAddress` on the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Move focus to the new step's heading so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (step !== "site") heading.current?.focus();
  }, [step]);
  useEffect(() => {
    if (phase.kind === "ready") readyBox.current?.querySelector("button")?.focus();
  }, [phase.kind]);

  async function start() {
    const url = parseImportUrl(address);
    if (url === null) {
      setPhase({ kind: "failed", reason: "invalid_url" });
      return;
    }
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    let progress = INITIAL_PROGRESS;
    setPhase({ kind: "running", progress });
    for await (const event of streamImport(url, {
      endpoint: IMPORT_ENDPOINT,
      signal: controller.signal,
    })) {
      if (controller.signal.aborted) return;
      if (event.type === "failed") {
        setPhase({ kind: "failed", reason: event.code });
        return;
      }
      progress = reduceProgress(progress, event);
      if (event.type === "result") {
        setPhase({ kind: "ready", progress, result: event.result });
        return;
      }
      setPhase({ kind: "running", progress });
    }
    if (!controller.signal.aborted) setPhase({ kind: "failed", reason: "unreachable" });
  }

  function openReview(result: ImportResult) {
    const next = draftFromResult(result);
    setDraft(next);
    setSettings((s) => ({ ...s, notifyEmail: s.notifyEmail || next.email }));
    setStep("review");
  }

  // Without a Churchy website there is no draft to review.
  const steps: readonly Step[] =
    mode === "munkaterOnly" ? STEPS.filter((id) => id !== "review") : STEPS;
  const index = steps.indexOf(step);

  function continueMunkaterOnly() {
    const parsed = parseExternalSiteUrl(externalUrl);
    if (!parsed.ok || parsed.url === null) {
      setExternalUrlError(t("munkaterOnly.invalid"));
      return;
    }
    setExternalUrl(parsed.url);
    setExternalUrlError(undefined);
    setStep("modules");
  }
  const progress = phase.kind === "running" || phase.kind === "ready" ? phase.progress : null;

  return (
    <div
      className="grid gap-8"
      data-testid="setup-wizard"
      data-step={step}
      data-mode={mode}
      data-plan={setupPlanKey(mode)}
    >
      <nav aria-label={t("steps.label")}>
        <ol
          className={cn(
            "grid list-none gap-2 p-0",
            steps.length === 4 ? "grid-cols-4" : "grid-cols-5",
          )}
        >
          {steps.map((id, i) => (
            <li
              key={id}
              data-step-id={id}
              aria-current={i === index ? "step" : undefined}
              className={cn(
                "grid content-start gap-1 border-t-[3px] pt-2 text-fs-2",
                i === index
                  ? "border-primary font-semibold text-text"
                  : i < index
                    ? "border-text/60 text-text"
                    : "border-border text-muted",
              )}
            >
              <span aria-hidden="true" className="tabular-nums">
                {i + 1}.
              </span>
              <span className="hidden sm:inline">{t(`steps.${id}`)}</span>
              <span className="sr-only sm:hidden">{t(`steps.${id}`)}</span>
              <span className="sr-only">
                {i < index ? t("steps.srDone") : i === index ? t("steps.srCurrent") : ""}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-3 mb-0 text-fs-3 font-semibold sm:hidden" aria-hidden="true">
          {t(`steps.${steps[index]!}`)}
        </p>
      </nav>

      {step !== "site" ? (
        <h2
          ref={heading}
          tabIndex={-1}
          className="m-0 text-fs-6 font-semibold tracking-[-0.01em] focus:outline-none"
        >
          {t(`headings.${step}`)}
        </h2>
      ) : null}

      {step === "site" ? (
        <Fieldset legend={t("mode.legend")} description={t("mode.description")}>
          <Radio
            name="setup-mode"
            label={t("mode.full")}
            checked={mode === "full"}
            onChange={() => setMode("full")}
            data-testid="mode-full"
          />
          <Radio
            name="setup-mode"
            label={t("mode.munkaterOnly")}
            checked={mode === "munkaterOnly"}
            onChange={() => setMode("munkaterOnly")}
            data-testid="mode-munkater-only"
          />
        </Fieldset>
      ) : null}

      {step === "site" && mode === "munkaterOnly" ? (
        <form
          className="grid max-w-2xl gap-5"
          noValidate
          data-testid="munkater-only-form"
          onSubmit={(e) => {
            e.preventDefault();
            continueMunkaterOnly();
          }}
        >
          <h2 className="m-0 text-fs-6 font-semibold tracking-[-0.01em]">
            {t("munkaterOnly.heading")}
          </h2>
          <p className="max-w-prose text-fs-4 text-muted">{t("munkaterOnly.lead")}</p>
          <Input
            label={t("munkaterOnly.address")}
            help={t("munkaterOnly.addressHelp")}
            placeholder={t("munkaterOnly.addressPlaceholder")}
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={externalUrl}
            error={externalUrlError}
            onChange={(e) => {
              setExternalUrl(e.target.value);
              setExternalUrlError(undefined);
            }}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="lg" data-testid="munkater-only-next">
              {t("munkaterOnly.next")}
            </Button>
          </div>
        </form>
      ) : null}

      {step === "site" && mode === "full" ? (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:items-center">
          <form
            className="grid gap-5"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (phase.kind !== "running") void start();
            }}
          >
            <h2 className="m-0 text-fs-6 font-semibold tracking-[-0.01em]">{t("site.heading")}</h2>
            <p className="max-w-prose text-fs-4 text-muted">{t("site.lead")}</p>
            <Input
              label={t("site.address")}
              help={t("site.addressHelp")}
              placeholder={t("site.addressPlaceholder")}
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={address}
              disabled={phase.kind === "running"}
              error={phase.kind === "failed" ? t(`site.errors.${phase.reason}`) : undefined}
              onChange={(e) => {
                setAddress(e.target.value);
                if (phase.kind === "failed") setPhase({ kind: "idle" });
              }}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="lg" disabled={phase.kind === "running"}>
                {t("site.start")}
              </Button>
            </div>
            <p className="text-fs-2 text-muted">{t("site.privacy")}</p>
            {phase.kind === "ready" ? (
              <Alert tone="success" title={t("site.readyTitle")} role="status">
                <p>{t("site.readyBody")}</p>
                <p className="mt-3" ref={readyBox}>
                  <Button
                    size="lg"
                    onClick={() => openReview(phase.result)}
                    data-testid="open-review"
                  >
                    {t("site.openReview")}
                  </Button>
                </p>
              </Alert>
            ) : null}
          </form>

          <div className="grid gap-5" data-testid="setup-stage">
            {progress ? (
              <>
                <Builder
                  completed={progress.completed}
                  running={phase.kind === "running"}
                  className="rounded-card shadow-raised ring-1 ring-border"
                />
                <ImportProgress progress={progress} />
              </>
            ) : (
              <div className="grid gap-3 border-t border-border pt-5" data-testid="setup-idle">
                <p className="m-0 text-fs-3 text-muted">{t("site.idleHint")}</p>
                <ol className="m-0 grid list-decimal gap-1.5 pl-5 text-fs-3 marker:text-muted">
                  {IMPORT_STAGES.map((stage) => (
                    <li key={stage}>{t(`progress.stages.${stage}.label`)}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {step === "review" && draft ? (
        <ReviewStep
          draft={draft}
          onChange={setDraft}
          onBack={() => setStep("site")}
          onNext={() => setStep("modules")}
        />
      ) : null}

      {step === "modules" ? (
        <ModulesStep
          plan={plan}
          selection={modules}
          onChange={(next) => {
            setModules(next);
            setInvites((list) => pruneInvites(list, next));
          }}
          onBack={() => setStep(mode === "munkaterOnly" ? "site" : "review")}
          onNext={() => setStep("invites")}
        />
      ) : null}

      {step === "invites" ? (
        <InviteStep
          selection={modules}
          invites={invites}
          settings={settings}
          onInvites={setInvites}
          onSettings={setSettings}
          onBack={() => setStep("modules")}
          onNext={() => setStep("done")}
        />
      ) : null}

      {step === "done" && (mode === "munkaterOnly" || draft) ? (
        <DoneStep
          outcome={{
            draft: mode === "munkaterOnly" ? null : draft,
            externalSiteUrl: mode === "munkaterOnly" ? externalUrl : null,
            modules,
            invites,
            settings,
          }}
          {...(exampleSiteHref ? { siteHref: exampleSiteHref } : {})}
        />
      ) : null}
    </div>
  );
}
