import { describe, expect, it } from "vitest";
import type { Tenant } from "@churchy/contracts";
import { PLATFORM_DEFAULTS } from "@churchy/presets";
import { contrastRatio, defaultThemeConfig, THEMES } from "@churchy/themes";
import {
  FALLBACK_SITE_CONFIG,
  siteConfigForOrganization,
  siteConfigForTenant,
  themeFromSiteTheme,
} from "./site-config";

const tenant = (overrides: Partial<Tenant> = {}): Tenant => ({
  id: "t-minta",
  slug: "minta",
  name: "Minta Egyházközség",
  denomination: "ref",
  status: "active",
  siteConfig: {},
  planKey: "ingyenes",
  wsTier: "none",
  organizationId: null,
  launchedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("themeFromSiteTheme", () => {
  it("maps the platform default theme to the Tábla defaults", () => {
    expect(themeFromSiteTheme(PLATFORM_DEFAULTS.theme)).toEqual(defaultThemeConfig("tabla"));
  });

  it("maps colours, font pairing, radius and hero style of a Tábla site", () => {
    expect(
      themeFromSiteTheme({
        themeId: "tabla",
        colors: { primary: "#1F2A26", secondary: "#e8502f", accent: "#2f4858" },
        fontPairing: "board",
        heroStyle: "text-only",
        radius: "large",
      }),
    ).toEqual({
      themeId: "tabla",
      colors: { primary: "#1f2a26", accent: "#e8502f" },
      fontPairing: "tabla",
      heroStyle: "text-only",
      radius: "round",
    });
  });

  it("renders each launch theme on its own stylesheet with its own fonts", () => {
    expect(THEMES.ujsag.available).toBe(true);
    expect(
      themeFromSiteTheme({
        themeId: "ujsag",
        colors: { primary: "#1b2a6b", secondary: "#ee2a86" },
        fontPairing: "bulletin",
        heroStyle: "image-split",
        radius: "none",
      }),
    ).toEqual({
      themeId: "ujsag",
      colors: { primary: "#1b2a6b", accent: "#ee2a86" },
      fontPairing: "bulletin",
      heroStyle: "image-split",
      radius: "square",
    });
  });

  it("maps a stored retired theme to a launch theme and keeps the colours readable", () => {
    const kozossegi = themeFromSiteTheme({
      themeId: "kozossegi",
      colors: { primary: "#2a6f97", secondary: "#e07a1f" },
      fontPairing: "modern-sans",
      heroStyle: "text-only",
      radius: "large",
    });
    expect(kozossegi).toMatchObject({
      themeId: "ujsag",
      fontPairing: "bulletin",
      radius: "square",
    });
    expect(contrastRatio(kozossegi.colors.primary, THEMES.ujsag.surface)).toBeGreaterThanOrEqual(7);
    expect(
      themeFromSiteTheme({
        themeId: "klasszikus",
        colors: { primary: "#6e1f2e", secondary: "#c9a24b" },
        fontPairing: "serif-classic",
        heroStyle: "image-full",
        radius: "small",
      }),
    ).toMatchObject({ themeId: "tabla", fontPairing: "tabla", radius: "square" });
  });

  it("replaces a primary colour that fails contrast with its nearest accessible shade", () => {
    const theme = themeFromSiteTheme({
      ...PLATFORM_DEFAULTS.theme,
      colors: { primary: "#f0e68c", secondary: "#c9a24b" },
    });
    expect(theme.colors.primary).not.toBe("#f0e68c");
    expect(contrastRatio(theme.colors.primary, THEMES.tabla.surface)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("siteConfigForTenant", () => {
  it("takes denomination, name, term overrides and theme from the tenant", () => {
    const terminology = {
      serviceSchedule: {
        nom: "Alkalmaink",
        lower: "alkalmaink",
        slug: "alkalmaink",
        article: "az",
      },
    } as const;
    const config = siteConfigForTenant(
      tenant({
        siteConfig: {
          terminology,
          theme: { colors: { primary: "#1f4e79", secondary: "#f0b84a" } },
        },
      }),
    );
    expect(config).toMatchObject({
      tenantId: "t-minta",
      name: "Minta Egyházközség",
      denomination: "ref",
      terminology,
    });
    expect(config.theme.colors).toEqual({ primary: "#1f4e79", accent: "#f0b84a" });
  });

  it("uses the platform theme and no overrides when the tenant stores none", () => {
    const config = siteConfigForTenant(tenant({ denomination: "bapt" }));
    expect(config.terminology).toEqual({});
    expect(config.theme).toEqual(defaultThemeConfig("tabla"));
  });
});

describe("fallbacks", () => {
  it("the diocese gets its own denomination preset and its own name", () => {
    expect(
      siteConfigForOrganization({ name: "Minta Egyházmegye", denomination: "rk" }),
    ).toMatchObject({
      tenantId: null,
      name: "Minta Egyházmegye",
      denomination: "rk",
      terminology: {},
    });
    expect(siteConfigForOrganization(null).denomination).toBe("general");
    expect(siteConfigForOrganization(null).name).toBe(FALLBACK_SITE_CONFIG.name);
  });

  it("an unknown tenant falls back to the Catholic platform default", () => {
    expect(FALLBACK_SITE_CONFIG).toMatchObject({ tenantId: null, denomination: "rk" });
  });
});
