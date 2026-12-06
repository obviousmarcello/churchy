import { expect, test, type Page } from "@playwright/test";
import { switchPersona } from "./demo-helpers";

/**
 * D-25 AC1: switching a module off blocks it, it does not only hide it. As the demo owner every
 * module is switched off through Modulok: its nav item is gone, its route answers 404 and its
 * public page answers 404. Switched back on, the content is intact.
 */

interface Case {
  /** Modulok checkbox label. */
  label: string;
  /** `data-section` of the nav item (workspace and website editing), if the module has one. */
  nav?: string;
  /** Munkatér route that must 404. */
  route?: string;
  /** Public page that must 404. */
  publicPath?: string;
}

const WORKSPACE: Case[] = [
  { label: "HR-kérelmek", nav: "hr", route: "/munkater/hr" },
  { label: "Teremfoglalás", nav: "rooms", route: "/munkater/foglalas" },
  { label: "Naptárak", nav: "calendar", route: "/munkater/naptar" },
  { label: "Névjegyzék", nav: "directory", route: "/munkater/nevjegyzek" },
  { label: "Csapatok", nav: "teams", route: "/munkater/csapatok" },
  { label: "Szolgálati beosztás", nav: "rota", route: "/munkater/beosztas" },
];

const WEBSITE: Case[] = [
  {
    label: "Miserend",
    nav: "schedule",
    route: "/munkater/weboldal/rend",
    publicPath: "/miserend",
  },
  {
    label: "Heti hirdetések",
    nav: "announcements",
    route: "/munkater/weboldal/hirdetesek",
    publicPath: "/hirdetesek",
  },
  {
    label: "Munkatársaink",
    nav: "staff",
    route: "/munkater/weboldal/munkatarsak",
    publicPath: "/munkatarsaink",
  },
  { label: "Támogatás", publicPath: "/tamogatas" },
  {
    label: "Hírek",
    nav: "news",
    route: "/munkater/weboldal/hirek",
    publicPath: "/hirek",
  },
];

async function toggle(page: Page, label: string, on: boolean) {
  await page.goto("/munkater/weboldal/modulok");
  const box = page.getByLabel(label, { exact: true });
  if (on) await box.check();
  else await box.uncheck();
  await page.getByTestId("form-submit").click();
  await expect(page).toHaveURL(/\/munkater\/weboldal\/modulok\?mentve=1/);
  if (on) await expect(page.getByLabel(label, { exact: true })).toBeChecked();
  else await expect(page.getByLabel(label, { exact: true })).not.toBeChecked();
}

function navItem(page: Page, id: string) {
  return page.getByTestId("app-nav").locator(`[data-section="${id}"]`);
}

test.describe("Modulok block, not only hide (D-25)", () => {
  for (const c of [...WORKSPACE, ...WEBSITE]) {
    test(`${c.label}: off hides the nav item and 404s the pages, on restores them`, async ({
      page,
    }) => {
      await page.goto("/");
      await switchPersona(page, "tulajdonos");

      // Baseline: the module works.
      if (c.route !== undefined) {
        expect((await page.goto(c.route))?.status()).toBe(200);
      }
      if (c.publicPath !== undefined) {
        expect((await page.goto(c.publicPath))?.status()).toBe(200);
      }

      await toggle(page, c.label, false);
      try {
        await page.goto("/munkater");
        if (c.nav !== undefined) await expect(navItem(page, c.nav)).toHaveCount(0);
        if (c.route !== undefined) {
          expect((await page.goto(c.route))?.status()).toBe(404);
        }
        if (c.publicPath !== undefined) {
          expect((await page.goto(c.publicPath))?.status()).toBe(404);
        }
        // Modulok itself stays reachable, so the module can be switched back on.
        expect((await page.goto("/munkater/weboldal/modulok"))?.status()).toBe(200);
      } finally {
        await toggle(page, c.label, true);
      }

      if (c.route !== undefined) {
        const back = await page.goto(c.route);
        expect(back?.status()).toBe(200);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      }
      if (c.publicPath !== undefined) {
        const back = await page.goto(c.publicPath);
        expect(back?.status()).toBe(200);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      }
    });
  }
});
