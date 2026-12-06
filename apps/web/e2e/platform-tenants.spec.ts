import { expect, test, type Page } from "@playwright/test";
import {
  CHURCHES,
  axeSeriousOrCritical,
  currentPersona,
  openDemoMenu,
  optionName,
  personaSwitcher,
  switchContext,
  switchPersona,
} from "./demo-helpers";

/**
 * Platform console, per-church screen: the operator lists the churches, changes one church's plan
 * and switches one of its modules off; that church's Munkatér loses the module, another church is
 * unaffected, and a church owner does not even see the console (404).
 */

const OPERATOR = "Üzemeltető (Churchy)";

async function becomeOperator(page: Page) {
  await page.goto("/");
  await openDemoMenu(page);
  await personaSwitcher(page)
    .getByRole("button", { name: optionName(OPERATOR) })
    .click();
  await expect(currentPersona(page)).toHaveText(OPERATOR);
}

function navItem(page: Page, id: string) {
  return page.getByTestId("app-nav").locator(`[data-section="${id}"]`);
}

async function openChurch(page: Page, name: string) {
  await page.goto("/platform/egyhazak");
  await page.getByTestId("church-search").fill(name);
  await page.getByRole("button", { name: "Szűrés" }).click();
  await page.getByTestId("church-link").filter({ hasText: name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test.describe("platform console: churches", () => {
  test("is a 404 for visitors and church owners", async ({ page }) => {
    expect((await page.goto("/platform/egyhazak"))?.status()).toBe(404);
    await page.goto("/");
    await switchPersona(page, "tulajdonos");
    expect((await page.goto("/platform/egyhazak"))?.status()).toBe(404);
    expect((await page.goto("/platform/egyhazak/nincs-ilyen"))?.status()).toBe(404);
  });

  test("lists, searches and sorts the churches (Hungarian order)", async ({ page }) => {
    await becomeOperator(page);
    await page.goto("/platform/egyhazak");
    await expect(page.getByRole("heading", { level: 1, name: "Egyházak" })).toBeVisible();
    await expect(
      page
        .locator('nav[aria-label="Üzemeltetői menü"]')
        .getByRole("link", { name: "Egyházak", includeHidden: true }),
    ).toBeAttached();
    const rows = page.getByTestId("church-link");
    expect(await rows.count()).toBeGreaterThanOrEqual(3);
    const names = await rows.allTextContents();
    expect(names).toEqual([...names].sort(new Intl.Collator("hu").compare));
    expect(await axeSeriousOrCritical(page)).toEqual([]);

    await page.getByTestId("church-search").fill("dunaligeti");
    await page.getByRole("button", { name: "Szűrés" }).click();
    const found = await page.getByTestId("church-link").allTextContents();
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((n) => n.toLowerCase().includes("dunaligeti"))).toBe(true);

    await page.getByLabel("Irány").selectOption("desc");
    await page.getByRole("button", { name: "Szűrés" }).click();
    const desc = await page.getByTestId("church-link").allTextContents();
    expect(desc).toEqual([...found].reverse());
  });

  test("the operator changes a plan and switches a module off; only that church changes", async ({
    page,
  }) => {
    await becomeOperator(page);
    await openChurch(page, CHURCHES.reformed);

    // Plan: Munkatér M -> L, with the same catalog as the church's own Csomag page.
    await expect(page.getByTestId("church-workspace-plan")).toContainText("Munkatér M");
    await page.getByLabel("Munkatér csomagja").selectOption("ws_l300");
    await page.getByTestId("plan-save").click();
    await expect(page.getByTestId("plan-result")).toContainText("A csomag mentve");
    await expect(page.getByTestId("church-workspace-plan")).toContainText("Munkatér L");
    expect(await axeSeriousOrCritical(page)).toEqual([]);

    // Modules: locked rows are shown as such; switch rooms off.
    const rooms = page.locator('[data-testid="module-row"][data-module="ws.rooms"]');
    await expect(rooms).toHaveAttribute("data-effective", "true");
    await page.getByRole("checkbox", { name: "Teremfoglalás: bekapcsolva" }).uncheck();
    await page.getByTestId("modules-save").click();
    await expect(page.getByTestId("modules-result")).toContainText("A modulok mentve");
    await expect(rooms).toHaveAttribute("data-effective", "false");
    expect(await axeSeriousOrCritical(page)).toEqual([]);

    // That church's Munkatér lost the module ...
    await switchPersona(page, "tulajdonos");
    await switchContext(page, CHURCHES.reformed);
    await page.goto("/munkater");
    await expect(navItem(page, "rooms")).toHaveCount(0);
    expect((await page.goto("/munkater/foglalas"))?.status()).toBe(404);

    // ... another church is unaffected.
    await switchContext(page, CHURCHES.catholic);
    await page.goto("/munkater");
    await expect(navItem(page, "rooms")).toHaveCount(1);
    expect((await page.goto("/munkater/foglalas"))?.status()).toBe(200);
  });

  test("a module outside the plan shows as locked and cannot be switched", async ({ page }) => {
    await becomeOperator(page);
    await openChurch(page, CHURCHES.reformed);
    await page.getByLabel("Weboldal-csomag").selectOption("ingyenes");
    await page.getByLabel("Munkatér csomagja").selectOption("none");
    await page.getByTestId("plan-save").click();
    await expect(page.getByTestId("plan-result")).toBeVisible();
    const locked = page.locator('[data-testid="module-row"][data-entitled="false"]').first();
    await expect(locked).toContainText("A csomag nem tartalmazza");
    await expect(locked.getByRole("checkbox")).toHaveCount(0);
    expect(await axeSeriousOrCritical(page)).toEqual([]);
  });
});
