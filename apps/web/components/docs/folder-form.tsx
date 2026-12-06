"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Alert, Button, Checkbox, Fieldset, Input, Radio, Textarea } from "@churchy/ui";
import { useT } from "@/i18n/client";
import { INITIAL_FORM_STATE, type FormState } from "@/lib/admin/content-form";
import type { PolicyResult } from "@/server/policy";

type Action = (previous: FormState, form: FormData) => Promise<PolicyResult<FormState | undefined>>;

export interface FolderFormProps {
  action: Action;
  roles: readonly { value: string; label: string }[];
  teams: readonly { value: string; label: string }[];
  initial: {
    name: string;
    description: string;
    everyone: boolean;
    restricted: boolean;
    roles: readonly string[];
    teamIds: readonly string[];
  };
  cancelHref: string;
}

/** Create or edit a folder: name, who may open it, and whether it holds restricted staff files. */
export function FolderForm({ action, roles, teams, initial, cancelHref }: FolderFormProps) {
  const t = useT("munkater.docs.form");
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    async (previous, form) => {
      const result = await action(previous, form);
      return result.ok ? (result.value ?? INITIAL_FORM_STATE) : { status: "denied" };
    },
    INITIAL_FORM_STATE,
  );
  const errors = state.status === "invalid" ? state.errors : {};
  const values = state.status === "invalid" ? state.values : {};
  const [everyone, setEveryone] = useState(initial.everyone);
  const [restricted, setRestricted] = useState(initial.restricted);
  const selected = !everyone || restricted;

  return (
    <form
      action={formAction}
      noValidate
      className="flex max-w-2xl flex-col gap-5"
      data-testid="folder-form"
    >
      {state.status === "denied" ? (
        <Alert tone="danger" role="alert" title={t("deniedTitle")}>
          <p>{t("deniedBody")}</p>
        </Alert>
      ) : null}
      <Input
        name="name"
        label={t("name")}
        defaultValue={values["name"] ?? initial.name}
        error={errors["name"]}
        required
      />
      <Textarea
        name="description"
        label={t("description")}
        help={t("descriptionHelp")}
        optionalLabel={t("optional")}
        rows={3}
        defaultValue={values["description"] ?? initial.description}
        error={errors["description"]}
      />
      <Fieldset legend={t("audience")} description={t("audienceHelp")}>
        <input type="hidden" name="audience" value={selected ? "selected" : "everyone"} />
        <Radio
          name="audience-choice"
          label={t("everyone")}
          checked={!selected}
          disabled={restricted}
          onChange={() => setEveryone(true)}
          data-testid="audience-everyone"
        />
        <Radio
          name="audience-choice"
          label={t("selected")}
          checked={selected}
          onChange={() => setEveryone(false)}
          data-testid="audience-selected"
        />
        {selected ? (
          <div className="grid gap-5 border-l-2 border-border pl-4" data-testid="audience-lists">
            <Fieldset legend={t("roles")}>
              {roles.map((role) => (
                <Checkbox
                  key={role.value}
                  name="roles"
                  value={role.value}
                  label={role.label}
                  defaultChecked={initial.roles.includes(role.value)}
                />
              ))}
            </Fieldset>
            {teams.length > 0 ? (
              <Fieldset legend={t("teams")}>
                {teams.map((team) => (
                  <Checkbox
                    key={team.value}
                    name="teamIds"
                    value={team.value}
                    label={team.label}
                    defaultChecked={initial.teamIds.includes(team.value)}
                  />
                ))}
              </Fieldset>
            ) : null}
            {errors["audience"] !== undefined ? (
              <p role="alert" className="m-0 text-fs-3 font-semibold text-danger">
                {errors["audience"]}
              </p>
            ) : null}
          </div>
        ) : null}
      </Fieldset>
      <Checkbox
        name="restricted"
        label={t("restricted")}
        help={t("restrictedHelp")}
        checked={restricted}
        onChange={(event) => setRestricted(event.currentTarget.checked)}
      />
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Button type="submit" disabled={pending} data-testid="folder-save">
          {t("save")}
        </Button>
        <Link
          href={cancelHref}
          className="inline-flex min-h-11 items-center px-2 font-semibold text-primary"
        >
          {t("cancel")}
        </Link>
      </div>
    </form>
  );
}
