"use client";

import { useActionState } from "react";
import { Alert, Button, buttonClasses } from "@churchy/ui";
import { useT } from "@/i18n/client";
import { openLink, type LinkState } from "@/server/auth-actions";

const INITIAL: LinkState = { status: "idle" };

/** The *Belépés* button of an e-mail link, and what to do when the link is used up or expired. */
export function OpenLinkForm({
  tokenHash,
  type,
}: {
  tokenHash: string;
  type: "email" | "recovery";
}) {
  const t = useT("public.login.link");
  const tl = useT("public.login");
  const [state, formAction, pending] = useActionState(openLink, INITIAL);

  if (state.status === "unavailable") {
    return (
      <Alert
        tone="info"
        title={tl("unavailable.title")}
        role="status"
        data-testid="link-unavailable"
      >
        <p>{tl("unavailable.body")}</p>
      </Alert>
    );
  }
  if (state.status === "invalid") {
    return (
      <Alert tone="warning" title={t("invalidTitle")} role="alert" data-testid="link-invalid">
        <p>{t("invalidBody")}</p>
        <p>
          <a href="/belepes" className={buttonClasses({ variant: "primary", size: "md" })}>
            {t("again")}
          </a>
        </p>
      </Alert>
    );
  }

  return (
    <form action={formAction} className="grid gap-4" data-testid="link-form">
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value={type} />
      <Button type="submit" size="lg" loading={pending} data-testid="link-submit">
        {type === "recovery" ? t("resetSubmit") : t("submit")}
      </Button>
    </form>
  );
}
