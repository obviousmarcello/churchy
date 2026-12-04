import { expect, test } from "@playwright/test";
import { switchPersona } from "./demo-helpers";

// The app's print (A4, black on white): the shell's chrome is gone, the page opens with the
// church's name and the date, controls and decorative bars are not printed.

test.describe("print of the signed-in app", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await switchPersona(page, "iroda");
  });

  test("shows the church and the date on paper, not on the screen", async ({ page }) => {
    await page.goto("/munkater/naptar");
    const header = page.getByTestId("print-header");
    await expect(header).toBeHidden();

    await page.emulateMedia({ media: "print" });
    await expect(header).toBeVisible();
    await expect(header).toContainText("Szent Tivadar Plébánia");
    await expect(header).toContainText("Nyomtatva:");
    await expect(page.getByTestId("app-nav")).toBeHidden();
  });

  test("prints a request without its controls, on a white page in black text", async ({ page }) => {
    await page.goto("/admin/kerelmek");
    await page.locator('a[href^="/admin/kerelmek/"]:not([href*="urlapok"])').first().click();
    await expect(page.getByTestId("request-workflow")).toBeVisible();

    await page.emulateMedia({ media: "print" });
    await expect(page.getByTestId("print-header")).toBeVisible();
    await expect(page.getByTestId("request-workflow")).toBeHidden();
    await expect(page.locator("main button:visible")).toHaveCount(0);

    const colors = await page.evaluate(() => {
      const h1 = document.querySelector("main h1");
      const root = document.querySelector(".ws-print");
      return {
        text: h1 ? getComputedStyle(h1).color : null,
        background: root ? getComputedStyle(root).backgroundColor : null,
      };
    });
    expect(colors).toEqual({ text: "rgb(0, 0, 0)", background: "rgb(255, 255, 255)" });
  });

  test("hides the calendar navigation and keeps the month grid", async ({ page, isMobile }) => {
    // A browser lays a print out at the paper's width; the emulation keeps the phone's, which
    // shows the agenda list instead of the grid.
    test.skip(isMobile, "the month grid needs the paper's width");
    await page.goto("/munkater/naptar");
    await page.emulateMedia({ media: "print" });
    await expect(page.getByTestId("calendar-month")).toBeVisible();
    await expect(
      page.getByTestId("calendar-toolbar").getByRole("link", { name: "Ma" }),
    ).toBeHidden();
  });
});
