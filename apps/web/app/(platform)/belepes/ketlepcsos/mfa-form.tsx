"use client";

import { useActionState } from "react";
import { Alert, Button, Input } from "@churchy/ui";
import { useT } from "@/i18n/client";
import { mfaStep, type MfaState } from "./actions";

const INITIAL: MfaState = { status: "idle" };

/**
 * Client part of the second step: starts the enrolment (QR code and key from Supabase), then takes
 * the 6-digit code; with an existing TOTP factor it asks for the code right away. Works on the
 * server action `mfaStep` and keeps what it shows between submits.
 */
export function MfaForm({ challengeFactorId }: { challengeFactorId: string | null }) {
  const t = useT("public.login.mfa");
  const [state, formAction, pending] = useActionState(mfaStep, INITIAL);
  const factorId = challengeFactorId ?? state.factorId ?? null;
  const enrolling = challengeFactorId === null && state.status === "enrolling";
  const error = state.error ? t(`errors.${state.error}`) : undefined;

  if (factorId === null) {
    return (
      <form action={formAction} className="grid gap-5" data-testid="mfa-start">
        {error ? (
          <Alert tone="danger" role="alert">
            <p>{error}</p>
          </Alert>
        ) : null}
        <Button type="submit" name="intent" value="start" size="lg" loading={pending}>
          {t("start")}
        </Button>
      </form>
    );
  }

  return (
    <form action={formAction} noValidate className="grid gap-5" data-testid="mfa-verify">
      <input type="hidden" name="factorId" value={factorId} />
      <input type="hidden" name="intent" value="verify" />
      {enrolling && state.qr ? (
        <div className="grid gap-3">
          <h2 className="m-0 text-fs-4 font-semibold">{t("scanTitle")}</h2>
          <p className="m-0 text-fs-3 text-muted">{t("scanHelp")}</p>
          {/* The QR code is an SVG data URI made by Supabase Auth for this one enrolment. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={state.qr}
            alt={t("qrAlt")}
            width={192}
            height={192}
            className="rounded-[12px] border border-border bg-white p-2"
            data-testid="mfa-qr"
          />
          <p className="m-0 text-fs-2 text-muted">
            {t("secretLabel")}: <code className="break-all">{state.secret}</code>
          </p>
          <h2 className="m-0 mt-2 text-fs-4 font-semibold">{t("codeTitle")}</h2>
        </div>
      ) : null}
      {error ? (
        <Alert tone="danger" role="alert" data-testid="mfa-error">
          <p>{error}</p>
        </Alert>
      ) : null}
      <Input
        label={t("code")}
        help={t("codeHelp")}
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={8}
      />
      <Button type="submit" size="lg" loading={pending} data-testid="mfa-submit">
        {t("submit")}
      </Button>
    </form>
  );
}
