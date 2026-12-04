import { describe, expect, it } from "vitest";
import { mastheadLockup } from "./lockup";

describe("mastheadLockup", () => {
  it("takes the descriptor from the full name when it extends the short name", () => {
    expect(mastheadLockup("Szent Tivadar Plébánia", "Szent Tivadar", "Plébánia")).toEqual({
      first: "Szent Tivadar",
      second: "Plébánia",
    });
  });

  it("splits a trailing descriptor word off a long name", () => {
    expect(
      mastheadLockup(
        "Dunaligeti Református Egyházközség",
        "Dunaligeti Református Egyházközség",
        "Gyülekezet",
      ),
    ).toEqual({ first: "Dunaligeti Református", second: "Egyházközség" });
  });

  it("falls back to the community term, without touching the name", () => {
    expect(mastheadLockup("Szent Tivadar", "", "Plébánia")).toEqual({
      first: "Szent Tivadar",
      second: "Plébánia",
    });
    expect(mastheadLockup("Béke", null, "Gyülekezet")).toEqual({
      first: "Béke",
      second: "Gyülekezet",
    });
  });
});
