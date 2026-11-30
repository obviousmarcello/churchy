"use client";

import { useActionState } from "react";
import { Alert, Button, Input, buttonClasses } from "@churchy/ui";
import { useT } from "@/i18n/client";
import { chooseNewPassword, type NewPasswordState } from "@/server/auth-actions";

const INITIAL: NewPasswordState = { status: "idle" };

/** The new-password form: twice, so a typo does not lock the person out. */
export function NewPasswordForm() {
  const t = useT("public.login.newPassword");
  const [state, formAction, pending] = useActionState(chooseNewPassword, INITIAL);

  if (state.status === "expired") {
    return (
      <Alert
        tone="warning"
        title={t("expiredTitle")}
        role="alert"
        data-testid="new-password-expired"
      >
        <p>{t("expiredBody")}</p>
        <p>
          <a href="/belepes" className={buttonClasses({ variant: "primary", size: "md" })}>
            {t("again")}
          </a>
        </p>
      </Alert>
    );
  }

  const error = state.status === "error" && state.error ? t(`errors.${state.error}`) : undefined;
  return (
    <form action={formAction} noValidate className="grid gap-5" data-testid="new-password-form">
      <Input
        label={t("password")}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={10}
        required
        {...(error ? { error } : {})}
      />
      <Input
        label={t("confirm")}
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
      />
      <Button type="submit" size="lg" loading={pending} data-testid="new-password-submit">
        {t("submit")}
      </Button>
    </form>
  );
}
