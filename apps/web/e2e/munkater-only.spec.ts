import { expect, test, type APIResponse, type Page } from "@playwright/test";
import { CHURCHES, axeSeriousOrCritical, switchContext, switchPersona } from "./demo-helpers";

/**
 * The Munkatér-only plan (owner decision 2026-12-06): a church keeps its own website and uses only
 * the workspace. Its public address redirects (302) to the church's own site, or is a bare 404
 * without an address; website editing is hidden and a 404; the workspace, users, plan and Modulok
 * keep working; Beállítások shows the sign-in link with copy-ready snippets; switching the plan
 * back to Teljes restores the public site. The public host is simulated by `/demo/<slug>`.
 * Everything is fictitious demo data.
 */

const REFORMED_SLUG = "dunaligeti-reformatus";
const OWN_SITE = "https://example.org";

async function asOwner(page: Page, path: string, church: string = CHURCHES.reformed) {
  await page.goto("/");
  await switchPersona(page, "tulajdonos");
  await switchContext(page, church);
  await page.goto(path);
}

async function publicGet(page: Page, path: string): Promise<APIResponse> {
  return page.request.get(`/demo/${REFORMED_SLUG}${path === "/" ? "" : path}`, { maxRedirects: 0 });
}

async function choosePlan(page: Page, trigger: string) {
  await page.goto("/munkater/beallitasok/csomag");
  await page.getByRole("button", { name: trigger }).click();
  await page.getByTestId("plan-change-confirm").click();
}

function navItem(page: Page, id: string) {
  return page.getByTestId("app-nav").locator(`[data-section="${id}"]`);
}

test.describe("Csak Munkatér csomag", () => {
  test("the public address redirects, website editing is gone, the workspace works, Teljes restores the site", async ({
    page,
  }) => {
    await asOwner(page, "/munkater/beallitasok/csomag");

    // Before: a full church serves its public site and offers the new plan.
    expect((await publicGet(page, "/")).status()).toBe(200);
    await expect(page.getByTestId("plan-website-name")).toHaveText("Teljes");
    await expect(page.getByTestId("plan-catalog")).toContainText("Csak Munkatér");

    // Switch to Csak Munkatér without an address: a bare 404, never the Churchy site.
    await choosePlan(page, "Váltás: Csak Munkatér csomag");
    await expect(page.getByTestId("plan-website-name")).toHaveText("Csak Munkatér");
    await expect(page.getByTestId("plan-workspace-name")).toContainText("Munkatér M");
    await expect(page.getByTestId("plan-no-public-site")).toBeVisible();
    expect(await axeSeriousOrCritical(page)).toEqual([]);
    const missing = await publicGet(page, "/");
    expect(missing.status()).toBe(404);
    expect(await missing.text()).toBe("404");
    expect(missing.headers()["set-cookie"]).toBeUndefined();

    // The address: https only, in Hungarian.
    await page.goto("/munkater/beallitasok/sajat-weboldal");
    await page.getByLabel("A weboldal címe").fill("http://example.org");
    await page.getByTestId("form-submit").click();
    await expect(page.getByTestId("form-errors")).toBeVisible();
    await expect(page.getByText("Írj be érvényes, https:// kezdetű webcímet")).toBeVisible();
    await page.getByLabel("A weboldal címe").fill(OWN_SITE);
    await page.getByTestId("form-submit").click();
    await expect(page.getByTestId("saved-notice")).toBeVisible();

    // The login link and its snippets: a plain link and an inline-styled button, no script.
    const login = page.getByTestId("login-link");
    await expect(login.getByTestId("login-url-code")).toHaveText(
      `https://${REFORMED_SLUG}.churchy.hu/munkater`,
    );
    await expect(login.getByTestId("login-link-snippet-code")).toHaveText(
      `<a href="https://${REFORMED_SLUG}.churchy.hu/munkater">Belépés a Munkatérbe</a>`,
    );
    const button = (await login.getByTestId("login-button-snippet-code").textContent()) ?? "";
    expect(button).toMatch(/^<a href="https:\/\/[^"]+" style="[^"]*color:#[0-9a-f]{6}[^"]*">/);
    expect(button).toContain("background-color:#");
    expect(button).not.toMatch(/<script|class=|utm_/i);
    await login.getByTestId("login-url-copy").click();
    await expect(login.getByTestId("login-url-status")).not.toBeEmpty();
    expect(await axeSeriousOrCritical(page)).toEqual([]);

    // Every public request answers 302 to the church's own site: pages, feeds, sitemap, robots.
    for (const path of [
      "/",
      "/hirek",
      "/kapcsolat",
      "/sitemap.xml",
      "/robots.txt",
      "/esemenyek.ics",
    ]) {
      const res = await publicGet(page, path);
      expect(res.status(), path).toBe(302);
      expect(new URL(res.headers()["location"]!).href, path).toBe(new URL(OWN_SITE).href);
      expect(res.headers()["set-cookie"], path).toBeUndefined();
    }

    // Website editing is hidden and a 404; the settings and the workspace stay.
    for (const path of [
      "/munkater/weboldal",
      "/munkater/weboldal/hirek",
      "/munkater/weboldal/oldalak",
      "/munkater/weboldal/megjelenes",
      "/munkater/beallitasok/domain",
    ]) {
      expect((await page.goto(path))?.status(), path).toBe(404);
    }
    expect((await page.goto("/munkater/naptar"))?.status()).toBe(200);
    await expect(navItem(page, "calendar")).toBeVisible();
    for (const id of ["news", "announcements", "pages", "appearance", "domain", "adminHome"]) {
      await expect(navItem(page, id), id).toHaveCount(0);
    }
    for (const id of ["users", "modules", "plan", "billing", "externalSite"]) {
      await expect(navItem(page, id), id).toBeVisible();
    }
    for (const path of [
      "/munkater/beallitasok/felhasznalok",
      "/munkater/beallitasok/szamlazas",
      "/munkater/beallitasok/sajat-weboldal",
    ]) {
      expect((await page.goto(path))?.status(), path).toBe(200);
    }

    // Modulok lists workspace modules only.
    await page.goto("/munkater/weboldal/modulok");
    await expect(page.getByTestId("modules-form")).toContainText("Naptárak");
    await expect(page.getByTestId("modules-form")).not.toContainText("Hírek");
    await expect(page.getByTestId("modules-locked")).not.toContainText("Hírek");
    expect(await axeSeriousOrCritical(page)).toEqual([]);

    // Back to Teljes: the public site and the website editing are back, nothing was lost.
    await choosePlan(page, "Váltás: Teljes csomag");
    await expect(page.getByTestId("plan-website-name")).toHaveText("Teljes");
    expect((await publicGet(page, "/")).status()).toBe(200);
    expect((await publicGet(page, "/sitemap.xml")).status()).toBe(200);
    expect((await page.goto("/munkater/weboldal"))?.status()).toBe(200);
    expect((await page.goto("/munkater/weboldal/hirek"))?.status()).toBe(200);
    await expect(navItem(page, "news")).toBeVisible();
  });

  test("the Felsőliget demo church is Munkatér-only with its own website", async ({ page }) => {
    await asOwner(page, "/munkater", "Felsőligeti Plébánia");
    const res = await page.request.get("/demo/felsoliget", { maxRedirects: 0 });
    expect(res.status()).toBe(302);
    expect(new URL(res.headers()["location"]!).href).toBe(new URL(OWN_SITE).href);
    expect((await page.goto("/munkater/weboldal"))?.status()).toBe(404);
    await page.goto("/munkater/beallitasok/sajat-weboldal");
    await expect(page.getByLabel("A weboldal címe")).toHaveValue(OWN_SITE);
    await expect(page.getByTestId("login-url-code")).toHaveText(
      "https://felsoliget.churchy.hu/munkater",
    );
  });

  test("the setup wizard's first choice: only Munkatér asks for the address and skips the website steps", async ({
    page,
  }) => {
    await page.goto("/uj-egyhaz");
    await expect(page.getByTestId("setup-wizard")).toHaveAttribute("data-plan", "teljes");
    await page.getByTestId("mode-munkater-only").check();
    await expect(page.getByTestId("setup-wizard")).toHaveAttribute("data-plan", "munkater");
    expect(await axeSeriousOrCritical(page)).toEqual([]);

    await page.getByTestId("munkater-only-next").click();
    await expect(page.getByText("Írj be érvényes, https:// kezdetű webcímet.")).toBeVisible();
    await page.getByLabel("A jelenlegi weboldal címe").fill(OWN_SITE);
    await page.getByTestId("munkater-only-next").click();
    await expect(page.getByTestId("setup-wizard")).toHaveAttribute("data-step", "modules");
    await page.getByTestId("modules-next").click();
    await expect(page.getByTestId("setup-wizard")).toHaveAttribute("data-step", "invites");
    await page.getByTestId("invites-next").click();
    await expect(page.getByTestId("setup-done")).toBeVisible();
    await expect(page.locator('[data-item="externalSite"]')).toHaveAttribute("data-done", "true");
    await expect(page.locator('[data-item="login"]')).toBeVisible();
    expect(await axeSeriousOrCritical(page)).toEqual([]);
  });
});
