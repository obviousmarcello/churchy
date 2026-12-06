import { expect, test, type Page } from "@playwright/test";
import { axeSeriousOrCritical, switchPersona } from "./demo-helpers";

/**
 * One Események section (owner decision 2026-12-06): public (website) and internal events share
 * `/munkater/esemenyek` (one list, one form with a visibility control), the old `/admin/esemenyek…`
 * URLs redirect permanently, and publishing to the website stays behind the website permission.
 * Every test runs in a fresh demo session.
 */

async function as(page: Page, persona: Parameters<typeof switchPersona>[1], path: string) {
  await page.goto("/");
  await switchPersona(page, persona);
  await page.goto(path);
}

/** A labelled control; optional ones carry a "(nem kötelező)" suffix. */
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${label}\\s?(\\(nem kötelező\\))?$`));

async function openSidebar(page: Page) {
  const toggle = page.getByRole("button", { name: "Menü megnyitása" });
  if (await toggle.isVisible()) await toggle.click();
  return page.getByRole("navigation", { name: "Munkatér menü" });
}

test.describe("navigation", () => {
  test("the menu has one Események item and ⌘K one destination", async ({ page }) => {
    await as(page, "tulajdonos", "/munkater");
    const nav = await openSidebar(page);
    await expect(nav.locator('[data-nav-item="events"]')).toHaveCount(1);
    await expect(nav.locator('[data-nav-item="musicEvents"]')).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Események", exact: true })).toHaveCount(1);
    // The old website section no longer lists it a second time.
    await page.goto("/munkater/weboldal");
    const adminNav = await openSidebar(page);
    await expect(adminNav.getByRole("link", { name: "Események", exact: true })).toHaveCount(1);

    await page.keyboard.press("Control+k");
    const search = page.getByRole("combobox", { name: "Oldal keresése" });
    await search.fill("esemenyek");
    await expect(page.getByRole("option")).toHaveCount(1);
    await search.press("Enter");
    await expect(page).toHaveURL(/\/munkater\/esemenyek$/);
  });

  test("a music leader and a website editor both reach the section", async ({ page }) => {
    for (const persona of ["zenei", "szerkeszto"] as const) {
      await as(page, persona, "/munkater/esemenyek");
      await expect(page.getByRole("heading", { level: 1, name: "Események" })).toBeVisible();
      await expect(page.getByTestId("events-table")).toBeVisible();
    }
  });
});

test.describe("old URLs", () => {
  test("every /admin/esemenyek URL redirects permanently, the id included", async ({ request }) => {
    const cases = [
      ["/admin/esemenyek", "/munkater/esemenyek"],
      ["/admin/esemenyek/uj", "/munkater/esemenyek/uj"],
      ["/admin/esemenyek/abc-123", "/munkater/esemenyek/abc-123/szerkesztes"],
      ["/admin/esemenyek/abc-123/elonezet", "/munkater/esemenyek/abc-123/elonezet"],
      ["/admin/esemenyek/abc-123?mentve=1", "/munkater/esemenyek/abc-123/szerkesztes?mentve=1"],
    ] as const;
    for (const [from, to] of cases) {
      const response = await request.get(from, { maxRedirects: 0 });
      expect(response.status(), from).toBe(308);
      expect(
        new URL(response.headers()["location"]!, "http://x").pathname +
          new URL(response.headers()["location"]!, "http://x").search,
        from,
      ).toBe(to);
    }
  });
});

test.describe("list and form", () => {
  test("a public and an internal event: badges, the visibility filter, the website fields", async ({
    page,
  }) => {
    await as(page, "tulajdonos", "/munkater/esemenyek/uj");
    // Internal is the default; the website fields are not there until "Nyilvános" is chosen.
    await expect(field(page, "Láthatóság")).toHaveValue("staff");
    await expect(field(page, "Webcím")).toBeHidden();
    await field(page, "Cím").fill("Belső egyeztetés");
    await field(page, "Kezdés").fill("2030-04-10T17:00");
    await page.getByTestId("form-submit").click();
    await expect(page).toHaveURL(/\/munkater\/esemenyek\/[^/?]+/);

    await page.goto("/munkater/esemenyek/uj");
    await field(page, "Láthatóság").selectOption("public");
    await expect(field(page, "Webcím")).toBeVisible();
    await expect(field(page, "Kategória")).toBeVisible();
    await expect(field(page, "Leírás")).toBeVisible();
    await expect(field(page, "Helyszín")).toBeVisible();
    await expect(field(page, "Naptár")).toBeVisible();
    await field(page, "Cím").fill("Nyílt udvar");
    await field(page, "Kezdés").fill("2030-04-12T10:00");
    await page.getByTestId("form-submit").click();
    await expect(page).toHaveURL(/\/munkater\/esemenyek\/[^/?]+\/szerkesztes\?mentve=1$/);
    await expect(page.getByTestId("publish-state")).toHaveText("Piszkozat");

    await page.goto("/munkater/esemenyek?q=Nyílt");
    const table = page.getByTestId("events-table");
    await expect(table).toContainText("Nyílt udvar");
    await expect(table.locator('[data-visibility="public"]').first()).toHaveText("Nyilvános");

    await page.goto("/munkater/esemenyek?lathatosag=public");
    await expect(page.getByTestId("events-table")).toContainText("Nyílt udvar");
    await expect(page.getByTestId("events-table")).not.toContainText("Belső egyeztetés");
    await page.goto("/munkater/esemenyek?lathatosag=internal");
    await expect(page.getByTestId("events-table")).toContainText("Belső egyeztetés");
    await expect(page.getByTestId("events-table")).not.toContainText("Nyílt udvar");
    expect(await axeSeriousOrCritical(page)).toEqual([]);
  });

  test("without the website permission Nyilvános is not offered", async ({ page }) => {
    await as(page, "zenei", "/munkater/esemenyek/uj");
    const options = await field(page, "Láthatóság").locator("option").allTextContents();
    expect(options).not.toContain("Nyilvános");
    expect(options).toContain("Munkatársak");
    await expect(field(page, "Webcím")).toHaveCount(0);
  });

  test("the preview of a public event is under the merged section", async ({ page }) => {
    await as(page, "tulajdonos", "/munkater/esemenyek/uj");
    await field(page, "Láthatóság").selectOption("public");
    await field(page, "Cím").fill("Előnézeti est");
    await field(page, "Kezdés").fill("2030-05-01T18:00");
    await page.getByTestId("form-submit").click();
    await page.getByTestId("preview-link").click();
    await expect(page).toHaveURL(/\/munkater\/esemenyek\/[^/]+\/elonezet$/);
    await expect(page.getByTestId("preview-content")).toContainText("Előnézeti est");
  });
});

test.describe("old /admin URLs (one Munkatér app)", () => {
  test("every former /admin section redirects permanently, query string included", async ({
    request,
  }) => {
    const cases = [
      ["/admin", "/munkater/weboldal"],
      ["/admin/hirdetesek/uj", "/munkater/weboldal/hirdetesek/uj"],
      ["/admin/hirek/abc-123/elonezet", "/munkater/weboldal/hirek/abc-123/elonezet"],
      ["/admin/rend/kivetel?mentve=1", "/munkater/weboldal/rend/kivetel?mentve=1"],
      ["/admin/kerelmek/urlapok/teszt", "/munkater/weboldal/kerelmek/urlapok/teszt"],
      ["/admin/felhasznalok?mentve=1", "/munkater/beallitasok/felhasznalok?mentve=1"],
      ["/admin/szamlazas/fizetes/p1", "/munkater/beallitasok/szamlazas/fizetes/p1"],
      ["/admin/termek/blokkok/uj", "/munkater/beallitasok/termek/blokkok/uj"],
    ] as const;
    for (const [from, to] of cases) {
      const response = await request.get(from, { maxRedirects: 0 });
      expect(response.status(), from).toBe(308);
      const location = new URL(response.headers()["location"]!, "http://x");
      expect(location.pathname + location.search, from).toBe(to);
    }
  });
});
