import { expect, test, type Browser, type Page } from "@playwright/test";
import { axeSeriousOrCritical } from "./demo-helpers";

/**
 * The generated demo website of a site-builder draft (`/piszkozat/<token>/weboldal`): the public
 * church site rendered from the draft, no account, no database, no cookies, read-only. The demo
 * fixture church ("Mintavárosi Szent Példa Plébánia", Catholic) stands in for the crawled website.
 */

const ADDRESS = "pelda-plebania.hu";
const BANNER =
  "Bemutató weboldal, a megadott webhely alapján automatikusan készült vázlat. A tartalom nem hivatalos és 24 órán belül törlődik.";

async function buildDraft(page: Page): Promise<string> {
  await page.goto("/");
  await page.getByLabel("Írd be a jelenlegi weboldalad címét").fill(ADDRESS);
  await page.getByLabel(/Ez az én egyházközségem weboldala/).check();
  await page.getByTestId("landing-start-button").click();
  await expect(page).toHaveURL(/\/piszkozat\/[A-Za-z0-9_-]{22}$/, { timeout: 30_000 });
  return new URL(page.url()).pathname.split("/").pop()!;
}

/** A fresh browser context (no demo session from the landing page) for the cookie assertions. */
async function freshPage(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({
    baseURL,
    locale: "hu-HU",
    timezoneId: "Europe/Budapest",
  });
  return { context, page: await context.newPage() };
}

/** Every internal link of the page stays under the site's base path. */
async function expectLinksUnderBase(page: Page, base: string) {
  const hrefs = await page
    .locator("a[href]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? ""));
  const stray = hrefs.filter(
    (h) =>
      h.startsWith("/") &&
      !h.startsWith("//") &&
      h !== base &&
      !h.startsWith(`${base}/`) &&
      !h.startsWith(`${base}?`),
  );
  // The banner's way back to the review page is the one link above the base.
  expect(stray.filter((h) => h !== base.replace(/\/weboldal$/, ""))).toEqual([]);
}

test.describe("generated demo website", () => {
  test("opens from the preview, shows the banner and browses like a church site", async ({
    page,
    browser,
    baseURL,
  }) => {
    const token = await buildDraft(page);
    const base = `/piszkozat/${token}/weboldal`;

    // The preview's button leads to the site; the dead sign-up link is gone.
    await page.getByRole("link", { name: "Weboldal megtekintése" }).click();
    await expect(page).toHaveURL(new RegExp(`${base}$`));
    void browser;

    // A fresh client from here on: it must never receive a cookie.
    const { context, page: site } = await freshPage(browser, baseURL);
    const requested: string[] = [];
    site.on("request", (r) => requested.push(new URL(r.url()).origin));
    await site.goto(base);

    await expect(site).toHaveTitle("Mintavárosi Szent Példa Plébánia");
    const banner = site.getByTestId("draft-site-banner");
    await expect(banner).toContainText(BANNER);
    await expect(banner.getByRole("link", { name: "Vissza a vázlathoz" })).toHaveAttribute(
      "href",
      `/piszkozat/${token}`,
    );
    await expect(banner).toContainText("Forrás: plebania.example.hu");
    await expectLinksUnderBase(site, base);
    // No sign-in link on a demo website.
    await expect(site.locator('a[href*="/belepes"]')).toHaveCount(0);
    expect(await axeSeriousOrCritical(site)).toEqual([]);

    // Service schedule (the Catholic church's own term: miserend), through the nav.
    await expect(site.locator('a[href$="/miserend"]').first()).toHaveAttribute(
      "href",
      `${base}/miserend`,
    );
    await site.goto(`${base}/miserend`);
    await expect(site).toHaveURL(new RegExp(`${base}/miserend$`));
    await expect(site.getByTestId("draft-site-banner")).toBeVisible();
    await expect(site.getByRole("main")).toContainText("10:00");
    await expectLinksUnderBase(site, base);
    expect(await axeSeriousOrCritical(site)).toEqual([]);

    // News list and article.
    await site.goto(`${base}/hirek`);
    await expect(site.getByRole("main")).toContainText("Májusi ünnep");
    expect(await axeSeriousOrCritical(site)).toEqual([]);
    await site
      .getByRole("link", { name: /Májusi ünnep/ })
      .first()
      .click();
    await expect(site).toHaveURL(new RegExp(`${base}/hirek/[a-z0-9-]+$`));
    await expect(site.getByRole("heading", { level: 1 })).toContainText("Májusi ünnep");
    await expect(site.getByTestId("draft-site-banner")).toBeVisible();
    await expectLinksUnderBase(site, base);

    // A static page of the draft.
    await site.goto(`${base}/rolunk`);
    await expect(site.getByRole("heading", { level: 1 })).toContainText("Rólunk");
    // The page's images are neutral placeholders, never the third-party files.
    await expect(site.locator("main img")).toHaveCount(0);
    expect(await site.locator("main [data-image-placeholder]").count()).toBeGreaterThan(0);
    await expectLinksUnderBase(site, base);
    expect(await axeSeriousOrCritical(site)).toEqual([]);

    // Contact: office details are shown, the form is not (a demo website takes no submissions).
    await site.goto(`${base}/kapcsolat`);
    await expect(site.getByTestId("contact-details")).toBeVisible();
    await expect(site.getByTestId("draft-forms-notice")).toContainText(
      "Ez egy bemutató weboldal: az űrlapok nem működnek.",
    );
    await expect(site.locator("form")).toHaveCount(0);
    await expectLinksUnderBase(site, base);
    expect(await axeSeriousOrCritical(site)).toEqual([]);

    // Nothing was ever loaded from another origin, and no cookie was set anywhere in the flow.
    expect(new Set(requested)).toEqual(new Set([new URL(baseURL!).origin]));
    expect(await context.cookies()).toEqual([]);
    await context.close();
  });

  test("answers cookie-free, private and noindex on the wire", async ({ page, request }) => {
    const token = await buildDraft(page);
    for (const path of ["", "/miserend", "/hirek", "/kapcsolat"]) {
      const res = await request.get(`/piszkozat/${token}/weboldal${path}`);
      expect(res.status(), path).toBe(200);
      expect(res.headers()["set-cookie"], path).toBeUndefined();
      expect(res.headers()["x-robots-tag"], path).toContain("noindex");
      expect(res.headers()["referrer-policy"], path).toBe("no-referrer");
      expect(res.headers()["cache-control"], path).toContain("no-store");
      const html = await res.text();
      expect(html, path).toMatch(/<meta name="robots" content="noindex/);
      expect(html, path).toContain('name="referrer" content="no-referrer"');
    }
  });

  test("shows no way to submit anything", async ({ page, baseURL, browser }) => {
    const token = await buildDraft(page);
    const { context, page: site } = await freshPage(browser, baseURL);
    for (const path of ["", "/kapcsolat", "/miserend", "/hirek"]) {
      await site.goto(`/piszkozat/${token}/weboldal${path}`);
      // The schedule's day picker is a read-only GET form; nothing else posts anything.
      await expect(site.locator('form:not([data-testid="schedule-date-form"])')).toHaveCount(0);
    }
    await context.close();
  });

  test("a wrong token, a foreign path or a platform path is the 404 of any unknown page", async ({
    page,
    request,
  }) => {
    const token = await buildDraft(page);
    expect((await request.get(`/piszkozat/${"A".repeat(22)}/weboldal`)).status()).toBe(404);
    expect((await request.get(`/piszkozat/${"A".repeat(22)}/weboldal/hirek`)).status()).toBe(404);
    expect((await request.get(`/piszkozat/nincs-ilyen/weboldal`)).status()).toBe(404);
    // Platform areas are never served under a site's base path.
    for (const path of [
      "/munkater/weboldal",
      "/munkater",
      "/belepes",
      "/piszkozat/x",
      "/term/giving",
    ]) {
      expect((await request.get(`/piszkozat/${token}/weboldal${path}`)).status(), path).toBe(404);
    }
    // Features the draft does not contain are not there (events, staff, giving are off).
    for (const path of ["/esemenyek", "/munkatarsaink", "/tamogatas"]) {
      expect((await request.get(`/piszkozat/${token}/weboldal${path}`)).status(), path).toBe(404);
    }
    const res = await request.get(`/piszkozat/${"A".repeat(22)}/weboldal`);
    expect(res.headers()["set-cookie"]).toBeUndefined();
  });
});

test.describe("without demo mode and without the public builder", () => {
  const OFF = `http://localhost:${process.env.NO_DEMO_PORT ?? 3102}`;

  test("a generated site path is a cookie-free 404 (no builder, no drafts)", async ({
    request,
  }) => {
    for (const path of ["", "/hirek", "/miserend"]) {
      const res = await request.get(`${OFF}/piszkozat/${"A".repeat(22)}/weboldal${path}`);
      expect(res.status(), path).toBe(404);
      expect(res.headers()["set-cookie"], path).toBeUndefined();
    }
  });
});
