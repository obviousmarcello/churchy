import { expect, test, type Page } from "@playwright/test";
import { axeSeriousOrCritical, switchPersona, type PersonaKey } from "./demo-helpers";

/**
 * Internal documents library (FR-507, D-79): folders with team/role access, 404 for what the
 * actor may not open, accent-insensitive full-text search, upload with quota, audited downloads,
 * and a 404 everywhere while the module is off.
 */

async function as(page: Page, persona: PersonaKey, path: string) {
  await page.goto("/");
  await switchPersona(page, persona);
  await page.goto(path);
}

async function axe(page: Page) {
  expect(await axeSeriousOrCritical(page)).toEqual([]);
}

const folder = (page: Page, name: string) =>
  page.getByTestId("docs-folder").filter({ hasText: name });

async function folderHref(page: Page, name: string): Promise<string> {
  return (await folder(page, name).getByRole("link").first().getAttribute("href")) as string;
}

test.describe("Documents library (D-79)", () => {
  test("an employee lists the folders they may open, searches and downloads", async ({ page }) => {
    await as(page, "iroda", "/munkater/dokumentumok");
    await expect(page.getByTestId("docs-page")).toBeVisible();
    await expect(folder(page, "Szabályzatok")).toBeVisible();
    await expect(folder(page, "Sablonok")).toBeVisible();
    await expect(page.getByTestId("docs-new-folder")).toHaveCount(0);
    await axe(page);

    await folder(page, "Szabályzatok").getByRole("link").first().click();
    await expect(page.getByTestId("docs-folder-page")).toBeVisible();
    await expect(page.getByTestId("docs-file").first()).toBeVisible();
    await expect(page.getByTestId("upload-form")).toHaveCount(0);
    await axe(page);

    const response = await page.request.get(
      (await page.getByTestId("docs-download").first().getAttribute("href")) as string,
    );
    expect(response.status()).toBe(200);
    expect(response.headers()["content-disposition"]).toContain("attachment");
  });

  test("search finds PDF text, ignoring accents and case, and only in readable folders", async ({
    page,
  }) => {
    await as(page, "iroda", "/munkater/dokumentumok");
    await page.getByLabel("Keresés a dokumentumokban").fill("tuzoltó keszülek");
    await page.getByTestId("docs-search-submit").click();
    await expect(page.getByTestId("docs-results")).toBeVisible();
    await expect(page.getByTestId("docs-hit").first()).toContainText("Tűzvédelmi szabályzat");
    await expect(page.getByTestId("docs-hit").first()).toContainText("a szövegben");
    await axe(page);

    // Text of a restricted staff folder is never matched for someone outside its access list.
    await page.goto("/munkater/dokumentumok?q=munkaszerződés");
    await expect(page.getByTestId("docs-hit")).toHaveCount(0);
  });

  test("a folder the actor may not open is a 404, not listed and not searched", async ({
    page,
  }) => {
    await as(page, "vezeto", "/munkater/dokumentumok");
    const href = await folderHref(page, "Munkaköri leírások");

    await switchPersona(page, "onkentes");
    await page.goto("/munkater/dokumentumok");
    await expect(folder(page, "Munkaköri leírások")).toHaveCount(0);
    await expect(folder(page, "Személyi iratok")).toHaveCount(0);
    expect((await page.goto(href))?.status()).toBe(404);
    expect((await page.goto(`${href}/beallitasok`))?.status()).toBe(404);
    await page.goto("/munkater/dokumentumok?q=munkaköri");
    await expect(page.getByTestId("docs-hit")).toHaveCount(0);
  });

  test("restricted staff documents are readable only through their access list", async ({
    page,
  }) => {
    await as(page, "hr", "/munkater/dokumentumok");
    const href = await folderHref(page, "Személyi iratok");
    await page.goto(href);
    await expect(page.getByTestId("docs-folder-page")).toBeVisible();
    await expect(page.getByText("Személyi iratok").first()).toBeVisible();

    // The church leader manages the library but is not on the access list.
    await switchPersona(page, "vezeto");
    await page.goto("/munkater/dokumentumok");
    await expect(folder(page, "Személyi iratok")).toHaveCount(0);
    expect((await page.goto(href))?.status()).toBe(404);

    // Platform support (impersonation) is not let in either.
    await switchPersona(page, "uzemelteto");
    await page.goto(href);
    await expect(page.getByTestId("docs-folder-page")).toHaveCount(0);
    await expect(page.getByTestId("docs-file")).toHaveCount(0);
  });

  test("a manager creates a folder, uploads a file, downloads it (logged) and deletes it", async ({
    page,
  }) => {
    await as(page, "vezeto", "/munkater/dokumentumok/uj");
    await axe(page);
    await page.getByLabel("Mappa neve").fill("Tesztmappa");
    await page.getByTestId("audience-selected").check();
    await page.getByLabel("Munkatárs", { exact: true }).check();
    await page.getByTestId("folder-save").click();
    await expect(page.getByTestId("docs-folder-page")).toHaveAttribute("data-folder", "Tesztmappa");
    await expect(page.getByTestId("folder-audience")).toContainText("Munkatárs");

    // Validation first, then a real file.
    await page.getByTestId("upload-submit").click();
    await expect(page.getByText("Válassz ki egy fájlt.")).toBeVisible();
    await page.getByTestId("upload-file").setInputFiles({
      name: "teszt.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
    });
    await page.getByLabel("Cím").fill("Teszt dokumentum");
    await page.getByTestId("upload-submit").click();
    await expect(
      page.getByTestId("docs-file").filter({ hasText: "Teszt dokumentum" }),
    ).toBeVisible();
    await axe(page);

    const href = (await page
      .getByTestId("docs-file")
      .filter({ hasText: "Teszt dokumentum" })
      .getByTestId("docs-download")
      .getAttribute("href")) as string;
    expect((await page.request.get(href)).status()).toBe(200);
    await page.reload();
    await expect(page.getByTestId("download-entry").first()).toContainText("Teszt dokumentum");

    await page.getByTestId("docs-delete-file").click();
    await page.getByTestId("docs-delete-file-confirm").click();
    await expect(page.getByTestId("docs-file")).toHaveCount(0);
    await page.getByTestId("docs-delete-folder").click();
    await page.getByTestId("docs-delete-folder-confirm").click();
    await expect(page).toHaveURL(/\/munkater\/dokumentumok$/);
    await expect(folder(page, "Tesztmappa")).toHaveCount(0);
  });

  test("a disallowed file type and an oversized file are refused", async ({ page }) => {
    await as(page, "vezeto", "/munkater/dokumentumok");
    await folder(page, "Szabályzatok").getByRole("link").first().click();
    await page.getByTestId("upload-file").setInputFiles({
      name: "program.exe",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("MZ"),
    });
    await page.getByTestId("upload-submit").click();
    await expect(page.getByText("Ez a fájltípus nem tölthető fel.")).toBeVisible();
    await page.getByTestId("upload-file").setInputFiles({
      name: "nagy.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
    });
    await page.getByTestId("upload-submit").click();
    await expect(page.getByText("A fájl legfeljebb 10 MB lehet.")).toBeVisible();
  });

  test("on a phone nothing scrolls sideways", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await as(page, "vezeto", "/munkater/dokumentumok");
    await folder(page, "Szabályzatok").getByRole("link").first().click();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await axe(page);
  });
});

test.describe("Documents module switch (D-25)", () => {
  test("off: the nav item is gone and every route is a 404; on: back with the content", async ({
    page,
  }) => {
    await as(page, "tulajdonos", "/munkater/dokumentumok");
    await expect(page.getByTestId("docs-page")).toBeVisible();
    const folderPath = await folderHref(page, "Szabályzatok");

    const toggle = async (on: boolean) => {
      await page.goto("/munkater/weboldal/modulok");
      const box = page.getByLabel("Belső dokumentumok", { exact: true });
      if (on) await box.check();
      else await box.uncheck();
      await page.getByTestId("form-submit").click();
      await expect(page).toHaveURL(/modulok\?mentve=1/);
    };

    await toggle(false);
    await page.goto("/munkater");
    await expect(page.getByTestId("app-nav").locator('[data-section="docs"]')).toHaveCount(0);
    expect((await page.goto("/munkater/dokumentumok"))?.status()).toBe(404);
    expect((await page.goto(folderPath))?.status()).toBe(404);

    await toggle(true);
    await page.goto(folderPath);
    await expect(page.getByTestId("docs-file").first()).toBeVisible();
  });
});
