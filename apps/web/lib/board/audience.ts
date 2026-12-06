import type { BoardAudience, WorkspaceRole } from "@churchy/contracts";

/**
 * The audience of a post as short labels (`Mindenki`, `Önkéntesek`, `Csapat: Kántorok`), for the
 * list and the detail page. Everybody covers the rest, so it stands alone. Pure: the labels are
 * passed in.
 */
export function audienceLabels(
  audience: BoardAudience,
  labels: {
    everyone: string;
    role: (role: WorkspaceRole) => string;
    team: (teamId: string) => string | null;
  },
): string[] {
  if (audience.everyone) return [labels.everyone];
  return [
    ...audience.roles.map((role) => labels.role(role)),
    ...audience.teamIds.flatMap((id) => {
      const name = labels.team(id);
      return name === null ? [] : [name];
    }),
  ];
}
