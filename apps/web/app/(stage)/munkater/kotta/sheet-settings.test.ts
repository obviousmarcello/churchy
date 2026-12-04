import { describe, expect, it } from "vitest";

import { SHEET_BUTTON_SIZES } from "@/lib/music/sheet-view";
import { DEFAULT_SHEET_SETTINGS, DEFAULT_SHEET_SIZES, SHEET_BASE_FONT_PX } from "./sheet-settings";

describe("the default text size of the chord sheet", () => {
  it("is one step of the size buttons on every device", () => {
    for (const size of Object.values(DEFAULT_SHEET_SIZES)) {
      expect(SHEET_BUTTON_SIZES).toContain(size);
    }
  });

  it("reads from a distance on a computer: lyrics of at least 28 px", () => {
    expect((SHEET_BASE_FONT_PX * DEFAULT_SHEET_SIZES.desktop) / 100).toBeGreaterThanOrEqual(28);
  });

  it("is the phone's for the server and the first render", () => {
    expect(DEFAULT_SHEET_SETTINGS.size).toBe(DEFAULT_SHEET_SIZES.phone);
  });
});
