import { expect, test } from "@playwright/test";
import { axeSeriousOrCritical } from "./demo-helpers";

/**
 * D-04 [UI]: the sign-in screens. The demo server has no real sign-in (the role switcher replaces
 * it), so these cover every screen's signed-out state, the e-mail link landing and the login
 * form's mail confirmations; the signed-in steps (2FA, new password) are covered by the unit tests
 * of `server/auth/` and on staging with Supabase.
 */

const SCREENS = [
  { path: "/belepes", card: "login-card" },
  {
    path: "/belepes/link?token_hash=abcdefghijklmnopqrstuvwxyz012345&type=email",
    card: "link-card",
  },
  {
    path: "/belepes/link?token_hash=abcdefghijklmnopqrstuvwxyz012345&type=recovery",
    card: "link-card",
  },
  { path: "/belepes/link", card: "link-card" },
  { path: "/belepes/uj-jelszo", card: "new-password-card" },
  { path: "/belepes/ketlepcsos", card: "two-factor-card" },
];

test.describe("sign-in screens", () => {
  for (const { path, card } of SCREENS) {
    test(`${path} passes axe at 360 px`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(path);
      await expect(page.getByTestId(card)).toBeVisible();
      expect(await axeSeriousOrCritical(page)).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("the e-mail link does nothing until the button is pressed; demo explains why", async ({
    page,
  }) => {
    await page.goto("/belepes/link?token_hash=abcdefghijklmnopqrstuvwxyz012345&type=email");
    await expect(page.getByTestId("auth-demo-note")).toBeVisible();
    // Keyboard only: the button is reachable and submits.
    const button = page.getByTestId("link-submit");
    await button.focus();
    await expect(button).toBeFocused();
    const box = await button.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("link-unavailable")).toBeVisible();
  });

  test("an incomplete link says what to do next", async ({ page }) => {
    await page.goto("/belepes/link?type=email");
    await expect(page.getByTestId("link-missing")).toBeVisible();
    await page.getByTestId("link-missing").getByRole("link").click();
    await expect(page).toHaveURL(/\/belepes$/);
  });

  test("signed-out visitors are sent back to sign in", async ({ page }) => {
    for (const path of ["/belepes/tovabb", "/belepes/kornyezet", "/belepes/fiok"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/belepes$/);
    }
    await page.goto("/belepes/uj-jelszo");
    await expect(page.getByTestId("new-password-expired")).toBeVisible();
    await page.goto("/belepes/ketlepcsos");
    await expect(page.getByTestId("two-factor-expired")).toBeVisible();
  });

  test("magic link and reset requests confirm without revealing the account", async ({ page }) => {
    await page.goto("/belepes");
    await page.getByLabel("E-mail-cím").fill("nincs.ilyen@pelda.hu");
    await page.getByRole("button", { name: "Belépési link küldése" }).click();
    await expect(page.getByTestId("login-link-sent")).toContainText("nincs.ilyen@pelda.hu");
    await page.getByRole("button", { name: "Elfelejtettem a jelszavam" }).click();
    await expect(page.getByTestId("login-reset-sent")).toBeVisible();
    expect(await axeSeriousOrCritical(page)).toEqual([]);
  });
});
