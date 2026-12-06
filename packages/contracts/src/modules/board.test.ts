import { describe, expect, it } from "vitest";
import { audienceIsEmpty, BoardPostInputSchema, resolveBoardRecipients } from "./board";

const source = {
  members: [
    { personId: "p-anna", wsRoles: ["volunteer" as const] },
    { personId: "p-bence", wsRoles: ["employee" as const, "teamLeader" as const] },
    { personId: "p-csilla", wsRoles: ["volunteer" as const] },
  ],
  teamMembers: [
    { teamId: "t-korus", personId: "p-csilla" },
    { teamId: "t-korus", personId: "p-dora" },
    { teamId: "t-tech", personId: "p-anna" },
  ],
};
const nobody = { everyone: false, roles: [], teamIds: [] };

describe("board audiences (D-80)", () => {
  it("an empty audience reaches nobody", () => {
    expect(audienceIsEmpty(nobody)).toBe(true);
    expect(resolveBoardRecipients(nobody, source)).toEqual([]);
    expect(audienceIsEmpty({ ...nobody, roles: ["volunteer"] })).toBe(false);
    expect(audienceIsEmpty({ ...nobody, teamIds: ["t-korus"] })).toBe(false);
    expect(audienceIsEmpty({ ...nobody, everyone: true })).toBe(false);
  });

  it("everybody is every person with a workspace role, not people who only sit in a team", () => {
    expect(resolveBoardRecipients({ ...nobody, everyone: true }, source)).toEqual([
      "p-anna",
      "p-bence",
      "p-csilla",
    ]);
  });

  it("roles and teams add up, once per person", () => {
    expect(resolveBoardRecipients({ ...nobody, roles: ["teamLeader"] }, source)).toEqual([
      "p-bence",
    ]);
    expect(
      resolveBoardRecipients({ ...nobody, roles: ["volunteer"], teamIds: ["t-korus"] }, source),
    ).toEqual(["p-anna", "p-csilla", "p-dora"]);
    expect(resolveBoardRecipients({ ...nobody, teamIds: ["t-unknown"] }, source)).toEqual([]);
  });
});

describe("board post input", () => {
  const body = { type: "doc" as const, content: [] };

  it("defaults to a post for nobody without confirmation", () => {
    const parsed = BoardPostInputSchema.parse({ title: "Hír", body });
    expect(parsed.audience).toEqual(nobody);
    expect(parsed.requiresConfirmation).toBe(false);
  });

  it("rejects a blank title and an unknown role", () => {
    expect(BoardPostInputSchema.safeParse({ title: "  ", body }).success).toBe(false);
    expect(
      BoardPostInputSchema.safeParse({
        title: "Hír",
        body,
        audience: { everyone: false, roles: ["pap"], teamIds: [] },
      }).success,
    ).toBe(false);
  });
});
