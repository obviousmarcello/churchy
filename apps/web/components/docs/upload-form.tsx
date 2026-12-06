"use client";

import { useActionState } from "react";
import { Alert, Button, Input, Select } from "@churchy/ui";
import { FormField } from "@/components/admin/form-field";
import { useT } from "@/i18n/client";
import { INITIAL_FORM_STATE, type FormState } from "@/lib/admin/content-form";
import { DOC_ACCEPT } from "@/lib/docs/files";
import type { PolicyResult } from "@/server/policy";

type Action = (previous: FormState, form: FormData) => Promise<PolicyResult<FormState | undefined>>;

/** Upload one file into a folder (PDF text is extracted on the server for the search). */
export function UploadForm({
  action,
  categories,
}: {
  action: Action;
  categories: readonly { value: string; label: string }[];
}) {
  const t = useT("munkater.docs.upload");
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    async (previous, form) => {
      const result = await action(previous, form);
      return result.ok ? (result.value ?? INITIAL_FORM_STATE) : { status: "denied" };
    },
    INITIAL_FORM_STATE,
  );
  const errors = state.status === "invalid" ? state.errors : {};
  const values = state.status === "invalid" ? state.values : {};
  return (
    <form
      action={formAction}
      noValidate
      className="flex max-w-xl flex-col gap-4"
      data-testid="upload-form"
    >
      {state.status === "denied" ? (
        <Alert tone="danger" role="alert" title={t("deniedTitle")}>
          <p>{t("deniedBody")}</p>
        </Alert>
      ) : null}
      <FormField label={t("file")} help={t("fileHelp")} error={errors["file"]} required>
        {(control) => (
          <input
            {...control}
            type="file"
            name="file"
            accept={DOC_ACCEPT}
            className="block w-full"
            data-testid="upload-file"
          />
        )}
      </FormField>
      <Input
        name="title"
        label={t("title")}
        help={t("titleHelp")}
        optionalLabel={t("optional")}
        defaultValue={values["title"] ?? ""}
        error={errors["title"]}
      />
      <Select
        name="category"
        label={t("category")}
        options={[...categories]}
        defaultValue="other"
        error={errors["category"]}
      />
      <Button type="submit" disabled={pending} className="self-start" data-testid="upload-submit">
        {t("submit")}
      </Button>
    </form>
  );
}
