import { describe, expect, it } from "vitest";
import {
  LEGACY_THEME_IDS,
  THEMES,
  contrastRatio,
  migrateStoredTheme,
  resolveThemeConfig,
  themeForLegacy,
  validateThemeConfig,
  type StoredThemeInput,
} from "./index";

const stored = (over: Partial<StoredThemeInput> = {}): StoredThemeInput => ({
  themeId: "klasszikus",
  colors: { primary: "#6e1f2e", secondary: "#c9a24b" },
  fontPairing: "serif-classic",
  heroStyle: "image-full",
  radius: "small",
  ...over,
});

describe("migrateStoredTheme (FR-104: retired themes)", () => {
  it("maps by the old id when the denomination is unknown", () => {
    expect(migrateStoredTheme(stored({ themeId: "klasszikus" })).themeId).toBe("tabla");
    expect(migrateStoredTheme(stored({ themeId: "letisztult" })).themeId).toBe("tabla");
    expect(migrateStoredTheme(stored({ themeId: "kozossegi" })).themeId).toBe("ujsag");
  });

  it("maps by denomination when it is known: community-led to Újság, the rest to Tábla", () => {
    for (const id of LEGACY_THEME_IDS) {
      expect(migrateStoredTheme(stored({ themeId: id }), "bapt").themeId).toBe("ujsag");
      for (const d of ["rk", "gk", "ref", "ev", "unit", "general"]) {
        expect(migrateStoredTheme(stored({ themeId: id }), d).themeId).toBe("tabla");
      }
    }
    expect(themeForLegacy("kozossegi", "rk")).toBe("tabla");
  });

  it("falls back to Tábla for an unknown id", () => {
    expect(migrateStoredTheme(stored({ themeId: "nope" })).themeId).toBe("tabla");
    expect(migrateStoredTheme(stored({ themeId: "" })).themeId).toBe("tabla");
  });

  it("maps old font pairings and radius steps to the new theme's defaults", () => {
    const tabla = migrateStoredTheme(stored({ radius: "large" }), "rk");
    expect(tabla).toMatchObject({ themeId: "tabla", fontPairing: "board", radius: "none" });
    const ujsag = migrateStoredTheme(
      stored({ themeId: "kozossegi", fontPairing: "modern-sans", radius: "large" }),
      "bapt",
    );
    expect(ujsag).toMatchObject({ themeId: "ujsag", fontPairing: "bulletin", radius: "none" });
  });

  it("keeps the church's colours when they already pass the new theme's contrast", () => {
    const m = migrateStoredTheme(
      stored({ colors: { primary: "#1b2a6b", secondary: "#ee2a86" } }),
      "bapt",
    );
    expect(m.colors).toEqual({ primary: "#1b2a6b", secondary: "#ee2a86" });
  });

  it("replaces a colour that fails the new theme with the validator's suggestion", () => {
    // A mid navy passes AA on the cream paper but not the 7:1 that Újság's ink needs.
    const m = migrateStoredTheme(
      stored({ themeId: "kozossegi", colors: { primary: "#4d5fa8", secondary: "#ff5aa5" } }),
      "bapt",
    );
    expect(m.colors.primary).not.toBe("#4d5fa8");
    expect(contrastRatio(m.colors.primary, THEMES.ujsag.surface)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(m.colors.secondary, THEMES.ujsag.surface)).toBeGreaterThanOrEqual(3);
    expect(
      validateThemeConfig(
        resolveThemeConfig({
          themeId: m.themeId,
          colors: { primary: m.colors.primary, accent: m.colors.secondary },
        }),
      ),
    ).toEqual([]);
  });

  it("keeps hero style and an optional accent, and does not mutate its input", () => {
    const input = stored({
      colors: { primary: "#6e1f2e", secondary: "#c9a24b", accent: "#112233" },
    });
    const copy = structuredClone(input);
    const m = migrateStoredTheme(input);
    expect(m.heroStyle).toBe("image-full");
    expect(m.colors.accent).toBe("#112233");
    expect(input).toEqual(copy);
    expect(migrateStoredTheme(stored({ heroStyle: "huge" })).heroStyle).toBe("text-only");
  });

  it("leaves a launch-theme config alone, apart from a retired font pairing", () => {
    const current = stored({
      themeId: "ujsag",
      fontPairing: "board",
      radius: "large",
      colors: { primary: "#4d5fa8", secondary: "#ff5aa5" },
    });
    expect(migrateStoredTheme(current)).toEqual(current);
    expect(migrateStoredTheme({ ...current, fontPairing: "humanist" }).fontPairing).toBe(
      "bulletin",
    );
  });

  it("is idempotent", () => {
    const once = migrateStoredTheme(stored({ themeId: "kozossegi" }), "bapt");
    expect(migrateStoredTheme(once, "bapt")).toEqual(once);
  });
});
