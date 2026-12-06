"use client";

import { useActionState } from "react";
import { Alert, Button, Input, Textarea } from "@churchy/ui";
import { useT } from "@/i18n/client";
import { INITIAL_FORM_STATE, type FormState } from "@/lib/admin/content-form";
import type { PolicyResult } from "@/server/policy";

type Action = (previous: FormState, form: FormData) => Promise<PolicyResult<FormState | undefined>>;

function useForm(action: Action) {
  return useActionState<FormState, FormData>(async (previous, form) => {
    const result = await action(previous, form);
    return result.ok ? (result.value ?? INITIAL_FORM_STATE) : { status: "denied" };
  }, INITIAL_FORM_STATE);
}

/** Reference number and one-time code of an anonymous ticket. */
export function CodeForm({ action }: { action: Action }) {
  const t = useT("munkater.hr.anonymous");
  const [state, formAction, pending] = useForm(action);
  const errors = state.status === "invalid" ? state.errors : {};
  const values = state.status === "invalid" ? state.values : {};
  return (
    <form
      action={formAction}
      noValidate
      className="flex max-w-xl flex-col gap-4"
      data-testid="anonymous-code-form"
    >
      {state.status === "denied" ? (
        <Alert tone="danger" role="alert" title={t("failed")}>
          <p>{t("failedBody")}</p>
        </Alert>
      ) : null}
      <Input
        name="reference"
        label={t("reference")}
        help={t("referenceHelp")}
        defaultValue={values["reference"] ?? ""}
        autoComplete="off"
        required
        error={errors["reference"]}
      />
      <Input
        name="code"
        label={t("code")}
        help={t("codeHelp")}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        required
        error={errors["code"]}
      />
      <Button type="submit" disabled={pending} className="self-start" data-testid="code-submit">
        {t("open")}
      </Button>
    </form>
  );
}

/** A reply of the code holder. */
export function AnonymousReplyForm({ action }: { action: Action }) {
  const t = useT("munkater.hr.anonymous");
  const [state, formAction, pending] = useForm(action);
  const errors = state.status === "invalid" ? state.errors : {};
  return (
    <form
      action={formAction}
      noValidate
      className="flex flex-col gap-3"
      data-testid="anonymous-reply-form"
    >
      {state.status === "denied" ? (
        <Alert tone="danger" role="alert" title={t("failed")}>
          <p>{t("failedBody")}</p>
        </Alert>
      ) : null}
      <Textarea name="body" label={t("message")} rows={3} required error={errors["body"]} />
      <Button type="submit" disabled={pending} className="self-start" data-testid="reply-submit">
        {t("send")}
      </Button>
    </form>
  );
}

/** One plain POST button (leave the thread, dismiss the code). */
export function PostButton({
  action,
  children,
  testId,
  variant = "outline",
}: {
  action: () => Promise<unknown>;
  children: string;
  testId: string;
  variant?: "primary" | "secondary" | "outline";
}) {
  return (
    <form action={async () => void (await action())}>
      <Button type="submit" variant={variant} data-testid={testId}>
        {children}
      </Button>
    </form>
  );
}
