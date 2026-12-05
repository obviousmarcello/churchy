import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

const SHOWCASE = "/fejlesztes/komponensek";

async function axeSeriousOrCritical(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

const bgOf = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).backgroundColor);

test.describe("component showcase", () => {
  test("has landmarks and a working skip link", async ({ page }) => {
    await page.goto(SHOWCASE);
    await expect(page.getByRole("main")).toBeVisible();
    // The operator frame, not the marketing header and footer.
    await expect(page.locator('nav[aria-label="Üzemeltetői menü"]')).toBeAttached();
    await expect(page.getByTestId("dev-marker")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Komponenstár" })).toBeVisible();

    // The demo chip floats last in the tab order, so the skip link is the first focusable element.
    const skip = page.getByRole("link", { name: "Ugrás a tartalomra" });
    await page.keyboard.press("Tab");
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
  });

  for (const width of [360, 768, 1024, 1440]) {
    test(`does not scroll horizontally at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(SHOWCASE);
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("keyboard focus is visible", async ({ page }) => {
    await page.goto(SHOWCASE);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const outline = await page.evaluate(() => {
      const cs = getComputedStyle(document.activeElement!);
      return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
    });
    expect(outline.style).not.toBe("none");
    expect(outline.width).toBeGreaterThanOrEqual(2);
  });

  test("axe: 0 serious/critical violations", async ({ page }) => {
    await page.goto(SHOWCASE);
    await page.evaluate(() => document.fonts.ready);
    expect(await axeSeriousOrCritical(page)).toEqual([]);
  });

  test("axe: 0 serious/critical violations with a dialog open", async ({ page }) => {
    await page.goto(SHOWCASE);
    await page.getByRole("button", { name: "Törlés megerősítése" }).click();
    await expect(page.getByRole("dialog", { name: "Biztosan törlöd?" })).toBeVisible();
    expect(await axeSeriousOrCritical(page)).toEqual([]);
  });

  test("axe: 0 serious/critical violations on the home page", async ({ page }) => {
    await page.goto("/");
    expect(await axeSeriousOrCritical(page)).toEqual([]);
  });

  test("the header adapts: disclosure menu on small screens, plain nav on large ones", async ({
    page,
  }, testInfo) => {
    await page.goto(SHOWCASE);
    const header = page.getByTestId("showcase-header");
    const toggle = header.getByRole("button", { name: /^Menü (megnyitása|bezárása)$/ });
    const nav = header.getByRole("navigation", { name: "Főmenü" });
    if (testInfo.project.name === "mobile") {
      await expect(nav).toBeHidden();
      await toggle.click();
      await expect(toggle).toHaveAccessibleName("Menü bezárása");
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(nav.getByRole("link", { name: "Miserend" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(nav).toBeHidden();
      await expect(toggle).toBeFocused();
    } else {
      await expect(toggle).toBeHidden();
      await expect(nav.getByRole("link", { name: "Miserend" })).toBeVisible();
      const about = nav.getByRole("button", { name: "Rólunk" });
      await about.click();
      await expect(nav.getByRole("link", { name: "Munkatársaink" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(nav.getByRole("link", { name: "Munkatársaink" })).toBeHidden();
      await expect(about).toBeFocused();
    }
  });
});

test.describe("fonts", () => {
  test("Hungarian double-acute letters render in the theme fonts (latin-ext)", async ({ page }) => {
    await page.goto(SHOWCASE);
    await page.evaluate(() => document.fonts.ready);

    const info = await page.evaluate(async () => {
      const sample = "őŐűŰ";
      const heading = document.querySelector('[data-testid="font-heading-sample"]')!;
      const body = document.querySelector('[data-testid="font-body-sample"]')!;
      const headingFamily = getComputedStyle(heading).fontFamily;
      const bodyFamily = getComputedStyle(body).fontFamily;
      await document.fonts.load('600 24px "Barlow Semi Condensed"', sample);
      await document.fonts.load('400 17px "Literata"', sample);

      const loaded = [...document.fonts]
        .filter((f) => f.status === "loaded")
        .map((f) => ({ family: f.family.replaceAll('"', ""), range: f.unicodeRange }));
      const latinExt = (family: string) =>
        loaded.some((f) => f.family === family && /U\+0?100-/i.test(f.range));

      // A face that lacks the glyphs falls back, so the width differs from the pure fallback.
      const ctx = document.createElement("canvas").getContext("2d")!;
      const width = (font: string) => {
        ctx.font = font;
        return ctx.measureText(sample).width;
      };
      return {
        headingFamily,
        bodyFamily,
        headingText: heading.textContent,
        bodyText: body.textContent,
        checkHeading: document.fonts.check('600 24px "Barlow Semi Condensed"', sample),
        checkBody: document.fonts.check('400 17px "Literata"', sample),
        headingLatinExt: latinExt("Barlow Semi Condensed"),
        bodyLatinExt: latinExt("Literata"),
        headingUsesFont:
          width('600 40px "Barlow Semi Condensed", monospace') !== width("600 40px monospace"),
        bodyUsesFont: width('400 40px "Literata", monospace') !== width("400 40px monospace"),
      };
    });

    expect(info.headingFamily).toContain("Barlow Semi Condensed");
    expect(info.bodyFamily).toContain("Literata");
    for (const ch of ["ő", "Ő", "ű", "Ű"]) {
      expect(info.headingText + info.bodyText).toContain(ch);
    }
    expect(info.checkHeading).toBe(true);
    expect(info.checkBody).toBe(true);
    expect(info.headingLatinExt).toBe(true);
    expect(info.bodyLatinExt).toBe(true);
    expect(info.headingUsesFont).toBe(true);
    expect(info.bodyUsesFont).toBe(true);
  });

  test("font files are self-hosted", async ({ page }) => {
    const fontRequests: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "font") fontRequests.push(request.url());
    });
    await page.goto(SHOWCASE);
    await page.evaluate(() => document.fonts.ready);
    expect(fontRequests.length).toBeGreaterThan(0);
    for (const url of fontRequests) expect(new URL(url).origin).toBe(new URL(page.url()).origin);
  });
});

test.describe("runtime theming (no rebuild)", () => {
  // The preview region is the only part of the page in a church's theme.
  const primaryButton = (page: Page) => page.getByTestId("showcase-preview-primary");
  const region = (page: Page) => page.getByTestId("showcase-church-preview");

  test("the gallery itself is the product system: only the preview region is a church theme", async ({
    page,
  }) => {
    await page.goto(`${SHOWCASE}?primary=%230b3c5d`);
    // Parish Green, whatever the preview is set to.
    expect(await bgOf(page.getByTestId("playground-apply"))).toBe("rgb(0, 95, 63)");
    await expect(region(page)).toHaveAttribute("data-theme", "tabla");
    const heading = await page
      .getByRole("heading", { level: 1, name: "Komponenstár" })
      .evaluate((el) => getComputedStyle(el).fontFamily);
    expect(heading).toContain("Figtree");
  });

  test("the default config renders the Tábla board green in the preview", async ({ page }) => {
    await page.goto(SHOWCASE);
    expect(await bgOf(primaryButton(page))).toBe("rgb(31, 42, 38)");
  });

  test("the Tábla theme is offered and scopes to the preview", async ({ page }) => {
    await page.goto(`${SHOWCASE}?theme=tabla`);
    await expect(region(page)).toHaveAttribute("data-theme", "tabla");
    await expect(
      page.getByTestId("showcase-theme-switch").getByRole("link", { name: "Tábla" }),
    ).toHaveAttribute("aria-current", "page");
    // The radius step is not offered for the square Tábla.
    await expect(page.getByLabel("Lekerekítés")).toHaveCount(0);
  });

  test("colours in the config change the appearance on the server render", async ({ page }) => {
    await page.goto(`${SHOWCASE}?primary=%230b3c5d&accent=%23f2c14e&radius=round`);
    expect(await bgOf(primaryButton(page))).toBe("rgb(11, 60, 93)");
    const radius = await primaryButton(page).evaluate(
      (el) => getComputedStyle(el).borderTopLeftRadius,
    );
    // Tábla cuts its corners square whatever the step (3 px buttons).
    expect(radius).toBe("3px");
    const vars = await page.locator("#showcase-scope").evaluate((el) => ({
      primary: el.style.getPropertyValue("--c-primary"),
      accent: el.style.getPropertyValue("--c-accent"),
    }));
    expect(vars).toEqual({ primary: "#0b3c5d", accent: "#f2c14e" });
    // The tokens flow into other components too (header call to action, hero, cards).
    // The bar's call to action (the menu repeats it below 640 px).
    const cta = page.getByTestId("showcase-header").locator('a[href="#tamogatas"]').first();
    expect(await bgOf(cta)).toBe("rgb(11, 60, 93)");
  });

  test("an invalid colour in the config falls back to the defaults", async ({ page }) => {
    await page.goto(`${SHOWCASE}?primary=red`);
    expect(await bgOf(primaryButton(page))).toBe("rgb(31, 42, 38)");
  });

  test("editing the config on the page re-themes it live", async ({ page }) => {
    await page.goto(SHOWCASE);
    await page.waitForLoadState("networkidle"); // hydrated: the playground is a client form
    const before = await bgOf(primaryButton(page));
    await page.getByTestId("playground-primary").fill("#005f73");
    // Tábla also holds the marker to 3:1 on the board, so pick a light one.
    await page.getByTestId("playground-accent").fill("#f2c14e");
    await page.getByTestId("playground-apply").click();
    await page.mouse.move(0, 0); // leave the hover state
    await expect.poll(() => bgOf(primaryButton(page))).toBe("rgb(0, 95, 115)");
    expect(before).not.toBe("rgb(0, 95, 115)");
    await expect(page.getByTestId("playground-message")).toContainText("megfelel");
    expect(new URL(page.url()).search).toBe("");
  });

  test("a primary colour below 4.5:1 is flagged with a suggestion", async ({ page }) => {
    await page.goto(SHOWCASE);
    await page.waitForLoadState("networkidle");
    await page.getByTestId("playground-primary").fill("#d9a441");
    await page.getByTestId("playground-apply").click();
    await expect(page.getByTestId("playground-message")).toContainText("Javasolt árnyalat");
  });
});

test.describe("admin variant", () => {
  const SELECTOR = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="tab"]';

  async function smallTargets(scope: Locator) {
    return scope.locator(SELECTOR).evaluateAll((elements) =>
      elements
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map((el) => {
          // A checkbox's hit area is its whole label row.
          const target =
            el instanceof HTMLInputElement && el.type === "checkbox"
              ? (el.closest("label") ?? el)
              : el;
          const rect = target.getBoundingClientRect();
          return {
            name: el.textContent?.trim() || el.getAttribute("aria-label") || el.tagName,
            w: rect.width,
            h: rect.height,
          };
        })
        .filter((t) => t.w < 43.99 || t.h < 43.99),
    );
  }

  test("every interactive element is at least 44 x 44 px", async ({ page }) => {
    await page.goto(SHOWCASE);
    const admin = page.getByTestId("showcase-admin");
    expect(await admin.locator(SELECTOR).count()).toBeGreaterThan(10);
    expect(await smallTargets(admin)).toEqual([]);
  });

  test("dialog controls inside the admin scope are at least 44 x 44 px too", async ({ page }) => {
    await page.goto(SHOWCASE);
    const admin = page.getByTestId("showcase-admin");
    await admin.getByRole("button", { name: "Törlés" }).click();
    const dialog = admin.getByRole("dialog");
    await expect(dialog).toBeVisible();
    // Design v2: the dialog pops in (scale 0.96 → 1); measure the targets at rest.
    await dialog.evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
    );
    expect(await smallTargets(dialog)).toEqual([]);
  });

  test("uses the base font size of 17 px and high-contrast sans headings", async ({ page }) => {
    await page.goto(SHOWCASE);
    const admin = page.getByTestId("showcase-admin");
    const info = await admin.evaluate((el) => {
      const label = el.querySelector("label")!;
      return {
        font: getComputedStyle(label).fontSize,
        heading: getComputedStyle(el.querySelector("h3")!).fontFamily,
        bg: getComputedStyle(el).backgroundColor,
      };
    });
    expect(info.font).toBe("17px");
    expect(info.heading).toContain("Figtree");
    expect(info.heading).not.toContain("Cormorant");
    expect(info.bg).toBe("rgb(252, 253, 252)");
  });
});

test.describe("dev-only route", () => {
  test("is not indexable", async ({ page }) => {
    await page.goto(SHOWCASE);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });
});

test.describe("design system (UI-01)", () => {
  test("save confirmation: inline status and toast are announced", async ({ page }) => {
    await page.goto(SHOWCASE);
    await page.getByTestId("showcase-save-inline").click();
    await expect(page.getByTestId("showcase-save-status")).toHaveText("Mentve");
    await page.getByTestId("showcase-save-toast").click();
    const region = page.getByRole("region", { name: "Értesítések", exact: true });
    await expect(region.getByRole("status")).toContainText("A hirdetés mentve.");
    expect(await axeSeriousOrCritical(page)).toEqual([]);
    await region.getByRole("button", { name: "Értesítés bezárása" }).click();
    await expect(region.getByRole("status")).toHaveCount(0);
  });

  test("buttons, icon buttons and row actions are at least 44 x 44 px", async ({ page }) => {
    await page.goto(SHOWCASE);
    const small = await page
      .locator(
        '[data-testid="showcase-icon-buttons"] button, [data-testid="showcase-table"] button, #buttons button',
      )
      .evaluateAll((elements) =>
        elements
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0 && (r.width < 43.99 || r.height < 43.99)),
      );
    expect(small).toEqual([]);
  });

  test("the table keeps every column visible: no clipping, no sideways scroll", async ({
    page,
  }) => {
    for (const width of [360, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(SHOWCASE);
      const table = page.getByTestId("showcase-table");
      await table.scrollIntoViewIfNeeded();
      const clipped = await table.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return [...el.querySelectorAll("td, th")]
          .map((cell) => cell.getBoundingClientRect())
          .filter((r) => r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1)).length;
      });
      expect(clipped, `${width}px`).toBe(0);
      await expect(table.getByText("Kertész Dóra")).toBeVisible();
      await expect(table.getByText("Keresztelő")).toBeVisible();
    }
  });
});
