"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ImportStage } from "@churchy/contracts";
import { ArrowRightIcon, Alert, Button, Checkbox } from "@churchy/ui";
import { ImportProgress } from "@/components/setup/import-progress";
import { useT } from "@/i18n/client";
import { solvePow, type PowChallenge } from "@/lib/site-builder/pow";
import { INITIAL_PROGRESS, type ImportProgress as Progress } from "@/lib/setup/progress";
import { useLandingBuilder } from "./landing-builder";

type StreamEvent =
  | { type: "stage"; stage: ImportStage; status: "started" | "completed"; count?: number }
  | { type: "draft"; token: string; expiresAt: string }
  | { type: "failed"; code: string };

const ERROR_KEYS = {
  invalid_url: "invalidUrl",
  no_attestation: "noAttestation",
  invalid_request: "invalidRequest",
  bot_check: "botCheck",
  rate_limited: "rateLimited",
  busy: "busy",
  unavailable: "unavailable",
  robots_blocked: "robotsBlocked",
  unreachable: "unreachable",
  error: "error",
} as const;
type ErrorCode = keyof typeof ERROR_KEYS;

function reduce(state: Progress, e: Extract<StreamEvent, { type: "stage" }>): Progress {
  if (e.status === "started") return { ...state, running: e.stage };
  return {
    completed: state.completed.includes(e.stage) ? state.completed : [...state.completed, e.stage],
    running: state.running === e.stage ? null : state.running,
    counts: e.count === undefined ? state.counts : { ...state.counts, [e.stage]: e.count },
  };
}

/**
 * The landing page's start box: the address, the attestation, a hidden honeypot and a proof-of-work
 * (bot check without a third party). Streams the REAL build's events into the robots animation,
 * then opens the read-only draft preview at its secret URL. No cookie, no local storage.
 */
export function LandingStart() {
  const t = useT("public.siteBuilder");
  const router = useRouter();
  const builder = useLandingBuilder();
  const abort = useRef<AbortController | null>(null);
  const [url, setUrl] = useState("");
  const [attested, setAttested] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [phase, setPhase] = useState<"idle" | "checking" | "running">("idle");
  const [progress, setProgress] = useState<Progress>(INITIAL_PROGRESS);
  const [error, setError] = useState<ErrorCode | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  async function start() {
    if (!attested) {
      setError("no_attestation");
      return;
    }
    setError(null);
    setPhase("checking");
    const controller = new AbortController();
    abort.current = controller;
    let code: ErrorCode | null = "error";
    let current: Progress = INITIAL_PROGRESS;
    try {
      const challengeRes = await fetch("/webhely-keszito/kihivas", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!challengeRes.ok) {
        // 404/503: the builder is switched off or misconfigured on this deployment.
        code = challengeRes.status === 404 || challengeRes.status === 503 ? "unavailable" : "error";
        throw new Error("challenge");
      }
      const challenge = (await challengeRes.json()) as PowChallenge;
      const counter = await solvePow(challenge, controller.signal);
      setPhase("running");
      builder.set(current, true);
      const res = await fetch("/webhely-keszito/epit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        // Same-origin only: sends no cookie on the public hosts (they set none), but keeps a host
        // behind a login wall (e.g. a protected preview) working. The server sets no cookie either way.
        credentials: "same-origin",
        body: JSON.stringify({
          url,
          attested: true,
          proof: { website: honeypot, pow: { ...challenge, counter } },
        }),
        signal: controller.signal,
      });
      if (res.body === null) throw new Error("no body");
      if (!(res.headers.get("content-type") ?? "").includes("ndjson")) {
        // Not our stream (e.g. a login wall or a platform error page): never parse it as events.
        code = res.status === 401 || res.status === 403 ? "unavailable" : "error";
        throw new Error("unexpected response");
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        buffer += value ?? "";
        const lines = buffer.split("\n");
        buffer = done ? "" : (lines.pop() ?? "");
        for (const l of lines) {
          if (!l.trim()) continue;
          const event = JSON.parse(l) as StreamEvent;
          if (event.type === "stage") {
            current = reduce(current, event);
            setProgress(current);
            builder.set(current, true);
          } else if (event.type === "draft") {
            code = null;
            builder.set({ ...current, completed: [...current.completed] }, false);
            router.push(`/piszkozat/${event.token}`);
          } else if (event.type === "failed") {
            code = (event.code in ERROR_KEYS ? event.code : "error") as ErrorCode;
          }
        }
        if (done) break;
      }
    } catch {
      if (controller.signal.aborted) code = null;
      // Otherwise keep the specific code set above ("unavailable" for a refused challenge).
    }
    if (code !== null) builder.set(INITIAL_PROGRESS, false);
    setPhase(code === null ? "running" : "idle");
    setError(code);
  }

  const busy = phase !== "idle";
  const errorText = error === null ? undefined : t(`errors.${ERROR_KEYS[error]}`);

  return (
    <div className="grid gap-4" data-testid="landing-start">
      <form
        id="kezdes"
        noValidate
        className="grid scroll-mt-28 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void start();
        }}
      >
        <div className="flex flex-col gap-2 rounded-card border border-border-strong bg-surface-raised p-1.5 shadow-xs outline-2 outline-offset-2 outline-transparent transition-[outline-color,border-color] duration-(--dur-2) focus-within:border-primary focus-within:outline-(--c-focus) sm:flex-row sm:items-center">
          <label htmlFor="landing-url" className="sr-only">
            {t("form.urlLabel")}
          </label>
          <input
            id="landing-url"
            name="cim"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            placeholder={t("form.urlLabel")}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-invalid={error === "invalid_url" ? true : undefined}
            className="min-h-12 min-w-0 flex-1 rounded-control border-0 bg-transparent px-3 text-fs-4 text-text outline-none placeholder:text-muted"
          />
          <Button type="submit" size="lg" disabled={busy} data-testid="landing-start-button">
            {phase === "checking" ? t("form.checking") : t("form.start")}
            <ArrowRightIcon />
          </Button>
        </div>
        {/* Honeypot: invisible to people and assistive technology; bots fill it. */}
        <div aria-hidden="true" style={{ position: "absolute", left: "-10000px" }}>
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>
        <div>
          <Checkbox
            label={t("form.attestation")}
            checked={attested}
            disabled={busy}
            error={error === "no_attestation" ? errorText : undefined}
            onChange={(e) => {
              setAttested(e.target.checked);
              if (e.target.checked && error === "no_attestation") setError(null);
            }}
          />
        </div>
      </form>

      {error !== null && error !== "no_attestation" ? (
        <Alert tone="danger" data-testid="landing-error">
          <p>{errorText}</p>
        </Alert>
      ) : null}

      {phase === "running" ? (
        <div data-testid="landing-progress">
          <ImportProgress progress={progress} />
        </div>
      ) : null}
      {phase === "checking" ? (
        <p role="status" className="m-0 text-fs-3 text-muted">
          {t("form.checking")}
        </p>
      ) : null}
    </div>
  );
}

/**
 * What the builder reads, stores and deletes: shown as its own band under the hero so the start
 * form stays short; the statements are the same ones the form's attestation relies on.
 */
export function LandingPrivacy({
  pages,
  hours,
  demo,
}: {
  pages: number;
  hours: number;
  demo: boolean;
}) {
  const t = useT("public.siteBuilder");
  return (
    <div className="grid gap-5 text-fs-2 text-muted" data-testid="landing-privacy">
      <p className="m-0 text-fs-3 font-semibold text-text">{t("form.privacyTitle")}</p>
      <ul className="m-0 grid list-none gap-x-10 gap-y-5 p-0 sm:grid-cols-2 lg:grid-cols-4">
        <li className="border-t border-border pt-3">{t("form.privacy.read", { pages })}</li>
        <li className="border-t border-border pt-3">{t("form.privacy.nothing")}</li>
        <li className="border-t border-border pt-3">{t("form.privacy.delete", { hours })}</li>
        <li className="border-t border-border pt-3">{t("form.privacy.data")}</li>
      </ul>
      <p className="m-0 max-w-[80ch]">
        {t("form.privacy.info")}{" "}
        <a href="/site-builder-info" className="text-primary underline underline-offset-2">
          {t("form.infoLink")}
        </a>
        .{demo ? ` ${t("form.demoNote")}` : null}
      </p>
    </div>
  );
}
