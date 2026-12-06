import { describe, expect, it } from "vitest";
import { audienceFromForm, audienceValues, roleField, teamField } from "./form";

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.set(k, v);
  return data;
};

describe("board audience form", () => {
  it("reads checkboxes into an audience and ignores teams that are not offered", () => {
    const audience = audienceFromForm(
      form({
        aud_everyone: "on",
        [roleField("volunteer")]: "on",
        [roleField("hrHandler")]: "on",
        [teamField("t1")]: "on",
        [teamField("elsewhere")]: "on",
      }),
      ["t1", "t2"],
    );
    expect(audience).toEqual({ everyone: true, roles: ["volunteer"], teamIds: ["t1"] });
  });

  it("an empty form reaches nobody", () => {
    expect(audienceFromForm(form({}), ["t1"])).toEqual({
      everyone: false,
      roles: [],
      teamIds: [],
    });
  });

  it("round-trips through the checkbox values", () => {
    const audience = { everyone: false, roles: ["leader" as const], teamIds: ["t2"] };
    const values = audienceValues(audience);
    expect(audienceFromForm(form(values), ["t1", "t2"])).toEqual(audience);
  });
});
