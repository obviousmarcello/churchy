import type {
  FontPairingId,
  HeroStyle,
  RadiusStep,
  ThemeColors,
  ThemeConfig,
  ThemeId,
} from "./types";

export interface FontPairing {
  /** CSS font stacks, including fallbacks. */
  heading: string;
  body: string;
  /** False until the font files are self-hosted by the stylesheet. */
  shipped: boolean;
}

const SANS_FALLBACK =
  'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** Each web font is followed by its size-adjusted local fallback face (css/fonts.css), so the font swap causes no layout shift. */

export const FONT_PAIRINGS: Record<FontPairingId, FontPairing> = {
  // Tábla: a semi-condensed grotesque for the board, tiles and headings; a book face for reading.
  tabla: {
    heading: `"Barlow Semi Condensed", "Barlow Semi Condensed Fallback", ${SANS_FALLBACK}`,
    body: '"Literata", "Literata Fallback", "Iowan Old Style", "Palatino Linotype", Georgia, serif',
    shipped: true,
  },
  // Újság: one variable grotesque with an optical-size axis for headlines and reading; the mono
  // face for facts (times, dates, places) is a theme token (`--font-mono`), not part of the pairing.
  bulletin: {
    heading: `"Bricolage Grotesque", "Bricolage Grotesque Fallback", ${SANS_FALLBACK}`,
    body: `"Bricolage Grotesque", "Bricolage Grotesque Fallback", ${SANS_FALLBACK}`,
    shipped: true,
  },
};

export interface RadiusScale {
  /** Chips inside controls, checkboxes, small swatches. */
  sm: string;
  /** Inputs and (in most themes) buttons. */
  md: string;
  /** Cards, table containers, images. */
  lg: string;
  /** Dialogs, popovers, menus, heroes. */
  xl: string;
}

/**
 * Corner radius steps (design v2: soft, modern shapes in every step). The ids are stored in site
 * configs, so they keep their names: `square` is the most restrained step, not literally square.
 * Each theme derives its semantic radii (`--radius-card`, `--radius-button` …) from the step in its
 * stylesheet, so a church's choice still changes every component.
 */
export const RADIUS_SCALES: Record<RadiusStep, RadiusScale> = {
  square: { sm: "8px", md: "12px", lg: "18px", xl: "22px" },
  soft: { sm: "10px", md: "14px", lg: "20px", xl: "24px" },
  round: { sm: "12px", md: "16px", lg: "26px", xl: "32px" },
};

export interface ThemeDefinition {
  id: ThemeId;
  /** Whether the theme's stylesheet exists yet. A theme without one falls back to Tábla styling. */
  available: boolean;
  /** Page surface and body text colours; used for contrast maths on the configurable colours. */
  surface: string;
  /** Darkest background text is placed on (bands, table headers). */
  surfaceSunken: string;
  text: string;
  defaults: {
    colors: ThemeColors;
    fontPairing: FontPairingId;
    heroStyle: HeroStyle;
    radius: RadiusStep;
  };
}

export const THEMES: Record<ThemeId, ThemeDefinition> = {
  // Theme A (redesign Phase 6): the hymn board. Four colours: the board (primary), the tile
  // (surface), ink (text) and the marker (accent).
  tabla: {
    id: "tabla",
    available: true,
    surface: "#f7f6f2",
    surfaceSunken: "#ecebe5",
    text: "#16181a",
    defaults: {
      colors: { primary: "#1f2a26", accent: "#e8502f" },
      fontPairing: "tabla",
      heroStyle: "text-only",
      radius: "square",
    },
  },
  // Theme B (redesign Phase 7): the riso bulletin. Two inks on paper: ink (the church's primary, all
  // text) and spot (the accent, marks and display only).
  ujsag: {
    id: "ujsag",
    available: true,
    surface: "#f3efe6",
    surfaceSunken: "#e9e4d8",
    text: "#1b2a6b",
    defaults: {
      colors: { primary: "#1b2a6b", accent: "#ee2a86" },
      fontPairing: "bulletin",
      heroStyle: "text-only",
      radius: "square",
    },
  },
};

/**
 * Whether the theme sets its own corners (Tábla and Újság are cut square), so the corner-radius
 * step has no effect on it and no control for it is offered.
 */
export function hasFixedCorners(themeId: ThemeId): boolean {
  return THEMES[themeId].defaults.radius === "square";
}

export function defaultThemeConfig(themeId: ThemeId = "tabla"): ThemeConfig {
  const d = THEMES[themeId].defaults;
  return {
    themeId,
    colors: { ...d.colors },
    fontPairing: d.fontPairing,
    heroStyle: d.heroStyle,
    radius: d.radius,
  };
}
