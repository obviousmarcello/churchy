"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Input, buttonClasses } from "@churchy/ui";
import { useT } from "@/i18n/client";
import {
  confirmTwoFactor,
  recoverTwoFactor,
  startTwoFactor,
  verifyTwoFactor,
  type TwoFactorState,
} from "@/server/auth-actions";

const IDLE: TwoFactorState = { status: "idle" };

function Expired() {
  const t = useT("public.login.twoFactor");
  return (
    <Alert tone="warning" title={t("expiredTitle")} role="alert" data-testid="two-factor-expired">
      <p>{t("expiredBody")}</p>
      <p>
        <a href="/belepes" className={buttonClasses({ variant: "primary", size: "md" })}>
          {t("again")}
        </a>
      </p>
    </Alert>
  );
}

/** A 6-digit code field (numeric keyboard on phones, filled by password managers). */
function CodeField({ error }: { error?: string | undefined }) {
  const t = useT("public.login.twoFactor");
  return (
    <Input
      label={t("code")}
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9 ]*"
      maxLength={7}
      required
      {...(error ? { error } : {})}
    />
  );
}

/** Setting up an authenticator: start → QR code + key + first code → recovery codes (once). */
export function TwoFactorSetup() {
  const t = useT("public.login.twoFactor");
  const [started, start, starting] = useActionState(startTwoFactor, IDLE);
  const [confirmed, confirm, confirming] = useActionState(confirmTwoFactor, started);
  const state = confirmed.status === "idle" ? started : confirmed;

  if (state.status === "expired") return <Expired />;
  if (state.status === "codes" && state.recoveryCodes) {
    return (
      <div className="grid gap-4" data-testid="two-factor-codes">
        <Alert tone="warning" title={t("codesTitle")} role="status">
          <p>{t("codesBody")}</p>
        </Alert>
        <ul
          aria-label={t("codesListLabel")}
          className="m-0 grid list-none grid-cols-2 gap-2 p-0 font-mono text-fs-3"
        >
          {state.recoveryCodes.map((code) => (
            <li key={code} className="rounded-sm bg-surface-sunken px-3 py-2 text-center">
              <code>{code}</code>
            </li>
          ))}
        </ul>
        <a href="/belepes/tovabb" className={buttonClasses({ variant: "primary", size: "lg" })}>
          {t("codesDone")}
        </a>
      </div>
    );
  }
  if (state.enrollment) {
    const error = state.error ? t(`errors.${state.error}`) : undefined;
    return (
      <form action={confirm} className="grid gap-5" data-testid="two-factor-enroll">
        <p className="m-0">{t("scan")}</p>
        {/* Supabase renders the QR code as an SVG data URI; no third-party request. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- data URI, not an optimisable image */}
        <img
          src={state.enrollment.qrSvg}
          alt={t("qrAlt")}
          width={200}
          height={200}
          className="mx-auto bg-white p-2"
        />
        <p className="m-0">
          {t("manual")} <code className="break-all">{state.enrollment.secret}</code>
        </p>
        <p className="m-0">{t("enter")}</p>
        <CodeField error={error} />
        <Button type="submit" size="lg" loading={confirming} data-testid="two-factor-confirm">
          {t("confirm")}
        </Button>
      </form>
    );
  }
  return (
    <form action={start} className="grid gap-4">
      {state.status === "error" && state.error ? (
        <Alert tone="danger" role="alert">
          <p>{t(`errors.${state.error}`)}</p>
        </Alert>
      ) : null}
      <Button type="submit" size="lg" loading={starting} data-testid="two-factor-start">
        {t("start")}
      </Button>
    </form>
  );
}

/** The code step of a sign-in, with the lost-phone way out (recovery code). */
export function TwoFactorPrompt() {
  const t = useT("public.login.twoFactor");
  const [state, verify, verifying] = useActionState(verifyTwoFactor, IDLE);
  const [recovery, recover, recovering] = useActionState(recoverTwoFactor, IDLE);
  const [lost, setLost] = useState(false);

  if (state.status === "expired" || recovery.status === "expired") return <Expired />;
  if (recovery.status === "recovered") {
    return (
      <Alert
        tone="success"
        title={t("recoveredTitle")}
        role="status"
        data-testid="two-factor-recovered"
      >
        <p>{t("recoveredBody")}</p>
        <p>
          <a
            href="/belepes/ketlepcsos?beallitas=1"
            className={buttonClasses({ variant: "primary", size: "md" })}
          >
            {t("continue")}
          </a>
        </p>
      </Alert>
    );
  }
  if (lost) {
    const error =
      recovery.status === "error" && recovery.error ? t(`errors.${recovery.error}`) : undefined;
    return (
      <form action={recover} className="grid gap-5" data-testid="two-factor-recovery">
        <p className="m-0">{t("recoveryLead")}</p>
        <Input
          label={t("recoveryCode")}
          name="code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          required
          {...(error ? { error } : {})}
        />
        <Button type="submit" size="lg" loading={recovering}>
          {t("recover")}
        </Button>
      </form>
    );
  }
  const error = state.status === "error" && state.error ? t(`errors.${state.error}`) : undefined;
  return (
    <div className="grid gap-4">
      <form action={verify} className="grid gap-5" data-testid="two-factor-prompt">
        <CodeField error={error} />
        <Button type="submit" size="lg" loading={verifying} data-testid="two-factor-verify">
          {t("verify")}
        </Button>
      </form>
      <Button type="button" variant="ghost" size="md" onClick={() => setLost(true)}>
        {t("lost")}
      </Button>
    </div>
  );
}
