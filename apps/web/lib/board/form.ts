/**
 * Form plumbing of the notice-board editor (D-80): the audience is posted as checkboxes
 * (`aud_everyone`, `aud_role_<role>`, `aud_team_<id>`) and turned into a `BoardAudience`. Pure.
 */
import type { BoardAudience, WorkspaceRole } from "@churchy/contracts";

/** Roles a post can be addressed to (the others are handler roles, not audiences). */
export const AUDIENCE_ROLES: readonly WorkspaceRole[] = [
  "leader",
  "employee",
  "volunteer",
  "teamLeader",
  "musicLeader",
];

export const EVERYONE_FIELD = "aud_everyone";
export const CONFIRM_FIELD = "requiresConfirmation";
export const roleField = (role: WorkspaceRole) => `aud_role_${role}`;
export const teamField = (teamId: string) => `aud_team_${teamId}`;

const on = (value: FormDataEntryValue | null | undefined): boolean =>
  value === "on" || value === "true";

/** The audience of a submitted editor; teams and roles that are not offered are ignored. */
export function audienceFromForm(
  form: Pick<FormData, "get">,
  teamIds: readonly string[],
): BoardAudience {
  return {
    everyone: on(form.get(EVERYONE_FIELD)),
    roles: AUDIENCE_ROLES.filter((role) => on(form.get(roleField(role)))),
    teamIds: teamIds.filter((id) => on(form.get(teamField(id)))),
  };
}

/** The checkbox values of an existing audience (`"on"` or `""`). */
export function audienceValues(audience: BoardAudience): Record<string, string> {
  const values: Record<string, string> = {
    [EVERYONE_FIELD]: audience.everyone ? "on" : "",
  };
  for (const role of AUDIENCE_ROLES)
    values[roleField(role)] = audience.roles.includes(role) ? "on" : "";
  for (const id of audience.teamIds) values[teamField(id)] = "on";
  return values;
}
