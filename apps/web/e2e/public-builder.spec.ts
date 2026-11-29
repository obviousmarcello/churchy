import { expect, test, type Page } from "@playwright/test";
import { axeSeriousOrCritical } from "./demo-helpers";

/**
 * The landing page's paste-URL box starts the build for anyone (here on the demo fixture: no
 * network, no key). Real progress events drive the robots animation, the result is a read-only
 * draft preview at a secret URL, and the whole flow is cookie-free.
 */

const ADDRESS = "pelda-plebania.hu";

async function startBuild(page: Page) {
  await page.goto("/");
  await page.getByLabel("Írd be a jelenlegi weboldalad címét").fill(ADDRESS);
  await page.getByLabel(/Ez az én egyházközségem weboldala/).check();
  await page.getByTestId("landing-start-button").click();
}

test.describe("landing: public build", () => {
  test("shows what is read, stored and deleted, and the attestation is required", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    const privacy = page.getByTestId("landing-privacy");
    await expect(privacy).toContainText("Semmit nem teszünk közzé");
    await expect(privacy).toContainText("24 óra múlva automatikusan törlődik");
    await expect(privacy).toContainText("Személyes adatot nem tárolunk");
    await expect(page.getByRole("link", { name: "a robotról és a tiltásról" })).toHaveAttribute(
      "href",
      "/site-builder-info",
    );
    const attestation = page.getByLabel(/Ez az én egyházközségem weboldala/);
    await expect(attestation).not.toBeChecked();
    expect(await axeSeriousOrCritical(page)).toEqual([]);

    await page.getByLabel("Írd be a jelenlegi weboldalad címét").fill(ADDRESS);
    await page.getByTestId("landing-start-button").click();
    await expect(
      page.getByText("Jelöld be, hogy ez a te egyházközséged weboldala").first(),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    void context;
  });

  test("an unusable address is refused with a generic message", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Írd be a jelenlegi weboldalad címét").fill("http://127.0.0.1/");
    await page.getByLabel(/Ez az én egyházközségem weboldala/).check();
    await page.getByTestId("landing-start-button").click();
    await expect(page.getByTestId("landing-error")).toContainText("nyilvános weboldal-címnek");
    await expect(page).toHaveURL(/\/$/);
  });

  test("builds from real progress events and opens the read-only draft preview", async ({
    page,
    request,
  }) => {
    await startBuild(page);
    await expect(page).toHaveURL(/\/piszkozat\/[A-Za-z0-9_-]{22}$/, { timeout: 30_000 });

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "A vázlat az új weboldaladhoz",
    );
    await expect(page.getByTestId("preview-church")).toContainText(
      "Mintavárosi Szent Példa Plébánia",
    );
    await expect(page.getByTestId("preview-expires")).toBeVisible();
    // Images are listed as source-linked candidates, never loaded.
    await expect(page.getByTestId("preview-image-list")).toBeVisible();
    await expect(page.locator("main img")).toHaveCount(0);
    expect(await axeSeriousOrCritical(page)).toEqual([]);

    // Not indexed, no referrer, and the call to action opens the generated demo website.
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    const token = new URL(page.url()).pathname.split("/").pop()!;
    const cta = page
      .getByTestId("preview-cta")
      .getByRole("link", { name: "Weboldal megtekintése" });
    await expect(cta).toHaveAttribute("href", `/piszkozat/${token}/weboldal`);
    await expect(page.getByTestId("preview-keep-note")).toContainText(
      "Ha szeretnéd megtartani és szerkeszteni, hamarosan létrehozhatod fiókkal",
    );
    // The dead sign-up link is gone.
    await expect(page.locator('a[href^="/uj-egyhaz"]')).toHaveCount(0);

    // Cookie-free and noindex on the wire (a fresh client: no demo session).
    const res = await request.get(page.url());
    expect(res.status()).toBe(200);
    expect(res.headers()["set-cookie"]).toBeUndefined();
    expect(res.headers()["x-robots-tag"]).toContain("noindex");
    expect(res.headers()["referrer-policy"]).toBe("no-referrer");
    expect(res.headers()["cache-control"]).toContain("no-store");

    await cta.click();
    await expect(page).toHaveURL(new RegExp(`/piszkozat/${token}/weboldal$`));
  });

  test("the robots animation follows the stage events while the build runs", async ({ page }) => {
    // Slow the stream down so the intermediate state is observable.
    await page.route("**/webhely-keszito/epit", async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      await new Promise((r) => setTimeout(r, 800));
      await route.fulfill({ response, body });
    });
    await startBuild(page);
    await expect(page.getByTestId("landing-progress")).toBeVisible();
    await expect(page).toHaveURL(/\/piszkozat\//, { timeout: 30_000 });
  });

  test("unknown or malformed tokens are 404 and the bot page explains the opt-out", async ({
    page,
    request,
  }) => {
    expect((await request.get("/piszkozat/nincs-ilyen")).status()).toBe(404);
    expect((await request.get(`/piszkozat/${"A".repeat(22)}`)).status()).toBe(404);
    await page.goto("/site-builder-info");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("ChurchySiteBuilder");
    await expect(page.locator("pre")).toContainText("User-agent: ChurchySiteBuilder");
    await expect(page.locator("pre")).toContainText("Disallow: /");
    expect(await axeSeriousOrCritical(page)).toEqual([]);
  });

  test("the endpoints set no cookie and answer generically", async ({ request }) => {
    const challenge = await request.get("/webhely-keszito/kihivas");
    expect(challenge.status()).toBe(200);
    expect(challenge.headers()["set-cookie"]).toBeUndefined();
    const refused = await request.post("/webhely-keszito/epit", {
      data: { url: "http://169.254.169.254/", attested: true },
    });
    expect(refused.headers()["set-cookie"]).toBeUndefined();
    expect((await refused.text()).trim()).toBe(
      JSON.stringify({ type: "failed", code: "invalid_url" }),
    );
  });
});
