import { describe, expect, it } from "vitest";
import { audienceLabels } from "./audience";

const labels = {
  everyone: "Mindenki",
  role: (r: string) => `szerep:${r}`,
  team: (id: string) => (id === "gone" ? null : `csapat:${id}`),
};

describe("audienceLabels", () => {
  it("everybody stands alone", () => {
    expect(audienceLabels({ everyone: true, roles: ["leader"], teamIds: ["t1"] }, labels)).toEqual([
      "Mindenki",
    ]);
  });

  it("lists roles then teams and skips teams that are gone", () => {
    expect(
      audienceLabels(
        { everyone: false, roles: ["volunteer", "leader"], teamIds: ["t1", "gone"] },
        labels,
      ),
    ).toEqual(["szerep:volunteer", "szerep:leader", "csapat:t1"]);
  });

  it("an empty audience has no labels", () => {
    expect(audienceLabels({ everyone: false, roles: [], teamIds: [] }, labels)).toEqual([]);
  });
});
