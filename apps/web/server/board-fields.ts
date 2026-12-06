import type { BoardPost, Team } from "@churchy/contracts";
import type { FieldDef, FormValues } from "@/lib/admin/content-form";
import { docValue } from "@/lib/admin/content";
import {
  AUDIENCE_ROLES,
  CONFIRM_FIELD,
  EVERYONE_FIELD,
  audienceValues,
  roleField,
  teamField,
} from "@/lib/board/form";
import { getT } from "@/i18n/server";

/** Field descriptors of the notice-board editor (translated), for `EntityForm`. */
export async function boardFields(teams: readonly Team[]): Promise<FieldDef[]> {
  const [t, roles] = await Promise.all([
    getT("munkater.board.fields"),
    getT("admin.users.wsRoles"),
  ]);
  return [
    { kind: "text", name: "title", label: t("title"), required: true },
    { kind: "content", name: "body", label: t("body"), help: t("bodyHelp"), required: true },
    { kind: "heading", name: "h_audience", label: t("audience") },
    { kind: "checkbox", name: EVERYONE_FIELD, label: t("everyone"), help: t("audienceHelp") },
    ...AUDIENCE_ROLES.map((role): FieldDef => ({
      kind: "checkbox",
      name: roleField(role),
      label: roles(role),
    })),
    ...teams.map((team): FieldDef => ({
      kind: "checkbox",
      name: teamField(team.id),
      label: t("team", { name: team.name }),
    })),
    { kind: "heading", name: "h_confirm", label: t("confirmation") },
    {
      kind: "checkbox",
      name: CONFIRM_FIELD,
      label: t("requiresConfirmation"),
      help: t("requiresConfirmationHelp"),
    },
  ];
}

/** Every posted field name of the editor (for `formValues()`). */
export function boardFieldNames(teams: readonly Pick<Team, "id">[]): string[] {
  return [
    "title",
    "body",
    EVERYONE_FIELD,
    ...AUDIENCE_ROLES.map(roleField),
    ...teams.map((team) => teamField(team.id)),
    CONFIRM_FIELD,
  ];
}

export function boardValues(post?: BoardPost): FormValues {
  return {
    title: post?.title ?? "",
    body: docValue(post?.body),
    ...audienceValues(post?.audience ?? { everyone: false, roles: [], teamIds: [] }),
    [CONFIRM_FIELD]: post?.requiresConfirmation ? "on" : "",
  };
}
