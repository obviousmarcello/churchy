"use client";

import { useActionState } from "react";
import { Alert, Button, Textarea } from "@churchy/ui";
import { useT } from "@/i18n/client";
import type { OneTapAnswer } from "@/server/one-tap";
import type { OneTapAction } from "@/lib/worship/one-tap-token";

type Action = (state: OneTapAnswer | null, form: FormData) => Promise<OneTapAnswer>;

/**
 * The confirmation of a one-tap link: opening the link only shows this form, the answer is sent
 * when the button is pressed (so mail scanners and link previews cannot answer for the person).
 * A decline may carry an optional reason that only the team's leaders see.
 */
export function AnswerForm({ action, kind }: { action: Action; kind: OneTapAction }) {
  const t = useT("public.rotaAnswer");
  const [state, formAction, pending] = useActionState(action, null);

  if (state?.status === "done") {
    return (
      <Alert tone="success" role="status" data-testid="one-tap-done">
        {state.action === "accept" ? t("doneAccept") : t("doneDecline")}
      </Alert>
    );
  }
  return (
    <form action={formAction} className="grid gap-4" data-testid="one-tap-form">
      {state !== null ? (
        <Alert tone="danger" role="alert">
          {t(state.status)}
        </Alert>
      ) : null}
      {kind === "decline" ? (
        <Textarea name="reason" label={t("reasonLabel")} help={t("reasonHint")} maxLength={500} />
      ) : null}
      <p className="m-0 text-fs-2 text-muted">{t("noPrefetch")}</p>
      <div>
        <Button type="submit" disabled={pending}>
          {kind === "accept" ? t("confirmAccept") : t("confirmDecline")}
        </Button>
      </div>
    </form>
  );
}
