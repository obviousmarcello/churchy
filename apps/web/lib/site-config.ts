import type {
  Denomination,
  Organization,
  SiteConfig as StoredSiteConfig,
  Tenant,
  TermForms,
} from "@churchy/contracts";
import { effectiveConfig } from "@churchy/presets";
import {
  FONT_PAIRINGS,
  THEMES,
  defaultThemeConfig,
  resolveThemeConfig,
  validateThemeConfig,
  type FontPairingId,
  type RadiusStep,
  type ThemeConfig,
} from "@churchy/themes";

/**
 * What the app shell renders a request with (SDD §5.1): the church's name, theme and terminology.
 * Built from the request's tenant (`tenants.current`) by `server/site-config.ts`; the pure
 * mapping lives here so it can be unit tested and used by the proxy and email contexts alike.
 * The root layout turns `theme` into CSS variables with `themeAttributes()`, so a change in the
 * admin re-themes the site on the next render, with no rebuild.
 */
export interface SiteConfig {
  /** The tenant this config belongs to; null for the diocese context and the fallback. */
  tenantId: string | null;
  /** Tenant name (`tenants.name`), or the organization's name in the diocese context. */
  name: string;
  theme: ThemeConfig;
  /** Denomination preset key; selects the default terminology (SDD §5.2, §5.3). */
  denomination: Denomination;
  /** The church's own term overrides, merged over the preset (`siteConfig.terminology`). */
  terminology: Record<string, TermForms>;
}

/**
 * Used only when the request names a tenant the data does not know (never in the demo): the
 * platform defaults with the Catholic preset, as before tenants were resolved per request.
 */
export const FALLBACK_SITE_CONFIG: SiteConfig = Object.freeze({
  tenantId: null,
  name: "Belvárosi Plébánia",
  theme: defaultThemeConfig("klasszikus"),
  denomination: "rk",
  terminology: {},
});

export type StoredTheme = StoredSiteConfig["theme"];

/** Contract font pairings (SDD §5.2) → the pairing ids of `@churchy/themes`. */
export const FONT_PAIRING: Record<StoredTheme["fontPairing"], FontPairingId> = {
  board: "tabla",
  bulletin: "bulletin",
  "serif-classic": "klasszikus",
  humanist: "letisztult",
  "modern-sans": "kozossegi",
};

/** Contract radius steps → `@churchy/themes` radius steps. */
export const RADIUS: Record<StoredTheme["radius"], RadiusStep> = {
  none: "square",
  small: "soft",
  large: "round",
};

/** The stored site theme as a `@churchy/themes` config, without any contrast correction. */
export function storedThemeToConfig(theme: StoredTheme): ThemeConfig {
  const themeId = THEMES[theme.themeId].available ? theme.themeId : "klasszikus";
  const pairing = FONT_PAIRING[theme.fontPairing];
  return resolveThemeConfig({
    themeId,
    colors: { primary: theme.colors.primary, accent: theme.colors.secondary },
    fontPairing: FONT_PAIRINGS[pairing].shipped ? pairing : defaultThemeConfig(themeId).fontPairing,
    heroStyle: theme.heroStyle,
    radius: RADIUS[theme.radius],
  });
}

/**
 * The stored site theme (`siteConfig.theme`, contract shape) as a `@churchy/themes` config:
 *
 * - `colors.secondary` (the decorative colour) is the themes' `accent`;
 * - a theme whose stylesheet has not shipped (`THEMES[id].available`) renders on the Klasszikus
 *   stylesheet, and an unshipped font pairing falls back to the theme's own fonts, so a tenant never
 *   gets an unstyled page (all three themes ship today);
 * - a primary colour that fails contrast on the surface (FR-103) is replaced by its nearest
 *   accessible shade.
 */
export function themeFromSiteTheme(theme: StoredTheme): ThemeConfig {
  const resolved = storedThemeToConfig(theme);
  const colors = { ...resolved.colors };
  for (const issue of validateThemeConfig(resolved)) colors[issue.field] = issue.suggestion;
  return { ...resolved, colors };
}

/** A church's site config: its denomination, term overrides and theme over the platform defaults. */
export function siteConfigForTenant(tenant: Tenant): SiteConfig {
  const config = effectiveConfig({
    name: tenant.name,
    denomination: tenant.denomination,
    siteConfig: tenant.siteConfig,
  });
  return {
    tenantId: tenant.id,
    name: tenant.name,
    theme: themeFromSiteTheme(config.theme),
    denomination: tenant.denomination,
    terminology: tenant.siteConfig.terminology ?? {},
  };
}

/**
 * The diocese context (SDD §25.7) has no church and no public site of its own: it renders with
 * the platform theme, the organization's name and the organization's own denomination preset, so
 * a Catholic diocese speaks of *plébániák* (redesign Phase 5, 2026-12-04; SDD §25.7 said the
 * neutral preset). Without an organization it falls back to the neutral *Általános keresztény*.
 */
export function siteConfigForOrganization(
  org: Pick<Organization, "name" | "denomination"> | null,
): SiteConfig {
  return {
    tenantId: null,
    name: org?.name ?? FALLBACK_SITE_CONFIG.name,
    theme: defaultThemeConfig("klasszikus"),
    denomination: org?.denomination ?? "general",
    terminology: {},
  };
}
