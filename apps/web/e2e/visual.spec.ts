import { expect, test, type Page } from "@playwright/test";

const SHOWCASE = "/fejlesztes/komponensek";
const WIDTHS = [360, 768, 1024, 1440] as const;

/** Waits until web fonts and images are ready so screenshots are deterministic. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map((img) => {
        img.loading = "eager"; // lazy images below the fold would never load otherwise
        return img.complete ? undefined : img.decode().catch(() => undefined);
      }),
    );
  });
}

for (const width of WIDTHS) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test.beforeEach(async ({ page }) => {
      await page.goto(SHOWCASE);
      await settle(page);
    });

    test("header", async ({ page }) => {
      const header = page.getByTestId("showcase-header");
      await header.scrollIntoViewIfNeeded();
      await expect(header).toHaveScreenshot(`header-${width}.png`);
    });

    test("header with open mobile menu", async ({ page }) => {
      test.skip(width >= 1024, "The menu is always visible from 1024 px");
      const wrapper = page.getByTestId("showcase-header");
      await wrapper.getByRole("button", { name: "Menü megnyitása" }).click();
      await wrapper.getByRole("button", { name: "Rólunk" }).click();
      const clip = await page.evaluate(() => {
        const header = document.querySelector('[data-testid="showcase-header"]')!;
        const nav = header.querySelector("nav")!;
        const a = header.getBoundingClientRect();
        const b = nav.getBoundingClientRect();
        const top = Math.min(a.top, b.top) + window.scrollY;
        const bottom = Math.max(a.bottom, b.bottom) + window.scrollY;
        return { x: 0, y: top - 8, width: window.innerWidth, height: bottom - top + 16 };
      });
      // The floating demo chip sits at a fixed viewport position and can land inside the clip.
      await page.addStyleTag({
        content:
          '[data-testid="demo-banner"], .fixed.bottom-0, header.sticky { visibility: hidden !important; }',
      });
      await expect(page).toHaveScreenshot(`header-menu-open-${width}.png`, {
        clip,
        fullPage: true,
      });
    });

    for (const variant of ["image-full", "image-split", "text-only"]) {
      test(`hero ${variant}`, async ({ page }) => {
        const hero = page.getByTestId(`showcase-hero-${variant}`).locator("section");
        await hero.scrollIntoViewIfNeeded();
        await expect(hero).toHaveScreenshot(`hero-${variant}-${width}.png`);
      });
    }

    test("cards", async ({ page }) => {
      const cards = page.getByTestId("showcase-cards");
      await cards.scrollIntoViewIfNeeded();
      await expect(cards).toHaveScreenshot(`cards-${width}.png`);
    });

    test("demo bar", async ({ page }) => {
      await expect(page.getByTestId("demo-banner")).toHaveScreenshot(`demo-bar-${width}.png`);
    });

    test("buttons", async ({ page }) => {
      const buttons = page.getByTestId("showcase-icon-buttons");
      await buttons.scrollIntoViewIfNeeded();
      await expect(buttons).toHaveScreenshot(`buttons-${width}.png`);
    });

    test("card variants", async ({ page }) => {
      const cards = page.getByTestId("showcase-card-variants");
      await cards.scrollIntoViewIfNeeded();
      await expect(cards).toHaveScreenshot(`card-variants-${width}.png`);
    });

    test("table", async ({ page }) => {
      const table = page.getByTestId("showcase-table");
      await table.scrollIntoViewIfNeeded();
      await expect(table).toHaveScreenshot(`table-${width}.png`);
    });

    test("page header", async ({ page }) => {
      const header = page.getByTestId("showcase-page-header");
      await header.scrollIntoViewIfNeeded();
      await expect(header).toHaveScreenshot(`page-header-${width}.png`);
    });

    test("footer", async ({ page }) => {
      // The gallery sits in the operator frame, so the sample footer is a part of `main` (no
      // `contentinfo` landmark any more): it is found in its own preview part.
      const footer = page.locator("#footer footer");
      await footer.scrollIntoViewIfNeeded();
      // The frame's fixed and sticky chrome (phone bar, tab bar, sidebar, the demo chip) floats
      // over the clip once the footer is scrolled into view: it is not part of the footer.
      await page.addStyleTag({
        content: '[data-testid="demo-banner"], .fixed, .sticky { visibility: hidden !important; }',
      });
      await expect(footer).toHaveScreenshot(`footer-${width}.png`);
    });
  });
}
