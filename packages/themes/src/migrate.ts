import { resolveThemeConfig, validateThemeConfig } from "./config";
import { THEMES, defaultThemeConfig } from "./registry";
import { HERO_STYLES, THEME_IDS, type ThemeId } from "./types";

/**
 * Theme ids that retired on 2026-12-04 (FR-104: two themes at launch). Tenants' stored site configs
 * may still carry them, so the contract enum keeps accepting them and `migrateStoredTheme()` maps
 * them on read.
 */
export const LEGACY_THEME_IDS = ["klasszikus", "letisztult", "kozossegi"] as const;
export type LegacyThemeId = (typeof LEGACY_THEME_IDS)[number];

/** Font pairing keys of the stored (contract) shape. */
export const STORED_FONT_PAIRINGS = ["board", "bulletin"] as const;
export type StoredFontPairing = (typeof STORED_FONT_PAIRINGS)[number];
export const LEGACY_STORED_FONT_PAIRINGS = ["serif-classic", "humanist", "modern-sans"] as const;

/** Stored radius key of the new themes: they cut their corners square whatever the step. */
const STORED_RADIUS = "none";

/**
 * Denominations (preset ids) whose public site is community-led, so a retired theme maps to Újság
 * rather than Tábla: the Baptist / free-church preset. Every other denomination, and an unknown
 * one, is schedule-led.
 */
export const COMMUNITY_LED_DENOMINATIONS: readonly string[] = ["bapt"];

const DEFAULT_STORED_PAIRING: Record<ThemeId, StoredFontPairing> = {
  tabla: "board",
  ujsag: "bulletin",
};

/** The stored theme (contract shape, `siteConfig.theme`), with loosely typed ids. */
export interface StoredThemeInput {
  themeId: string;
  colors: { primary: string; secondary: string; accent?: string | undefined };
  fontPairing: string;
  heroStyle: string;
  radius: string;
}

/** `T` with the ids narrowed to what the two launch themes use. */
export type MigratedTheme<T extends StoredThemeInput> = Omit<T, "themeId" | "fontPairing"> & {
  themeId: ThemeId;
  fontPairing: StoredFontPairing;
};

function isLegacyThemeId(id: unknown): id is LegacyThemeId {
  return typeof id === "string" && (LEGACY_THEME_IDS as readonly string[]).includes(id);
}

/** Which launch theme a retired theme becomes. Without a known denomination, by the old id. */
export function themeForLegacy(legacy: LegacyThemeId, denomination?: string | null): ThemeId {
  if (denomination) return COMMUNITY_LED_DENOMINATIONS.includes(denomination) ? "ujsag" : "tabla";
  return legacy === "kozossegi" ? "ujsag" : "tabla";
}

/**
 * Maps a stored site theme onto the two launch themes (FR-104), purely and on every read:
 *
 * - a retired `themeId` (`klasszikus`, `letisztult`, `kozossegi`) becomes `ujsag` for a
 *   community-led denomination and `tabla` otherwise; without a denomination `kozossegi` becomes
 *   `ujsag` and the others `tabla`;
 * - an unknown `themeId` becomes `tabla` (fail safe: a bad value never breaks rendering);
 * - a retired or unknown font pairing, and the radius step of a retired theme, become the new
 *   theme's defaults (Tábla and Újság have fixed corners and their own fonts);
 * - the church's colours are kept, but run through `validateThemeConfig()` so the new theme's
 *   contrast rules hold: a failing colour is replaced by the validator's suggestion.
 *
 * A config that already uses a launch theme is returned unchanged apart from a retired or unknown
 * font pairing. Hero style is kept (a valid one is the church's own choice).
 */
export function migrateStoredTheme<T extends StoredThemeInput>(
  theme: T,
  denomination?: string | null,
): MigratedTheme<T> {
  const retired = isLegacyThemeId(theme.themeId);
  const known = (THEME_IDS as readonly string[]).includes(theme.themeId);
  const themeId: ThemeId = retired
    ? themeForLegacy(theme.themeId as LegacyThemeId, denomination)
    : known
      ? (theme.themeId as ThemeId)
      : "tabla";
  const changed = retired || !known;

  const fontPairing: StoredFontPairing =
    known && (STORED_FONT_PAIRINGS as readonly string[]).includes(theme.fontPairing)
      ? (theme.fontPairing as StoredFontPairing)
      : DEFAULT_STORED_PAIRING[themeId];
  const radius = (changed ? STORED_RADIUS : theme.radius) as T["radius"];
  const heroStyle = (
    (HERO_STYLES as readonly string[]).includes(theme.heroStyle)
      ? theme.heroStyle
      : defaultThemeConfig(themeId).heroStyle
  ) as T["heroStyle"];

  let colors: T["colors"] = theme.colors;
  if (changed) {
    const resolved = resolveThemeConfig({
      themeId,
      colors: { primary: theme.colors.primary, accent: theme.colors.secondary },
    });
    const fixed = { ...resolved.colors };
    for (const issue of validateThemeConfig(resolved)) fixed[issue.field] = issue.suggestion;
    colors = { ...theme.colors, primary: fixed.primary, secondary: fixed.accent };
  }

  return { ...theme, themeId, colors, fontPairing, heroStyle, radius } as MigratedTheme<T>;
}

/** Whether the id is one of the launch themes (a guard for callers holding a loose string). */
export function isLaunchThemeId(id: unknown): id is ThemeId {
  return typeof id === "string" && Object.hasOwn(THEMES, id);
}
