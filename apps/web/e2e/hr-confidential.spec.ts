import { expect, test, type Page } from "@playwright/test";
import { axeSeriousOrCritical, switchPersona, type PersonaKey } from "./demo-helpers";

/**
 * D-74: confidential matters. Anonymous reporting with a one-time code, replies through the code,
 * read-only after the handover, 404 for everyone outside the scope, and the `ws.hr.confidential`
 * switch (content kept, nothing reachable while it is off).
 */

async function as(page: Page, persona: PersonaKey, path: string) {
  await page.goto("/");
  await switchPersona(page, persona);
  await page.goto(path);
}

async function axe(page: Page) {
  expect(await axeSeriousOrCritical(page)).toEqual([]);
}

async function submitAnonymous(page: Page, subject: string) {
  await as(page, "iroda", "/munkater/hr/uj");
  await page.getByRole("link", { name: "Bizalmas bejelentés" }).click();
  await page.getByLabel("A bejelentés tárgya").fill(subject);
  await page.getByLabel("Névtelenül küldöm").check();
  await page.getByTestId("form-submit").click();
  const reference = /HR-\d{4}-\d{4}/.exec(
    (await page.getByTestId("anonymous-code").textContent()) ?? "",
  )?.[0] as string;
  const code = (await page.getByTestId("access-code").textContent()) as string;
  return { reference, code };
}

async function openThread(page: Page, reference: string, code: string) {
  await page.goto("/munkater/hr/nevtelen");
  await page.getByLabel("Hivatkozási szám").fill(reference);
  await page.getByLabel("Hozzáférési kód").fill(code);
  await page.getByTestId("code-submit").click();
}

test.describe("Anonymous confidential tickets (D-74 AC3, AC4)", () => {
  test("code, reply through the code, handover makes the thread read-only", async ({ page }) => {
    const { reference, code } = await submitAnonymous(page, "Fiktív névtelen teszt");
    await axe(page);

    // The code can be dismissed; it is not shown again.
    await page.getByTestId("code-dismiss").click();
    await expect(page.getByTestId("access-code")).toHaveCount(0);

    // A wrong code and an unknown reference fail the same way.
    await page.goto("/munkater/hr/nevtelen");
    await axe(page);
    await page.getByLabel("Hivatkozási szám").fill(reference);
    await page.getByLabel("Hozzáférési kód").fill("AAAA-AAAA");
    await page.getByTestId("code-submit").click();
    await expect(page.getByTestId("anonymous-thread")).toHaveCount(0);
    await expect(page.getByRole("alert").first()).toBeVisible();

    await openThread(page, reference, code);
    await expect(page.getByTestId("anonymous-thread")).toBeVisible();
    await expect(page.getByTestId("anonymous-thread")).toContainText("Bizalmas bejelentés");
    await axe(page);
    await page.getByLabel("Válaszod").fill("Kiegészítés a bejelentéshez.");
    await page.getByTestId("reply-submit").click();
    await expect(page.getByTestId("message").filter({ hasText: "Kiegészítés" })).toHaveAttribute(
      "data-from",
      "you",
    );

    // The scoped handler reads it (with a reason), answers and hands it over.
    await switchPersona(page, "bizalmas");
    await page.goto("/munkater/hr/bizalmas");
    const row = page.locator(`[data-testid="confidential-row"][data-reference="${reference}"]`);
    await row.getByRole("link").click();
    await page.getByLabel("Betekintés oka").fill("Az új bejelentés átnézése");
    await page.getByTestId("reason-submit").click();
    await expect(page.getByTestId("hr-ticket")).toBeVisible();
    await page.getByLabel("Üzenet", { exact: true }).fill("Köszönjük, foglalkozunk vele.");
    await page.getByTestId("reply-submit").click();
    await expect(page.getByTestId("message").filter({ hasText: "foglalkozunk" })).toBeVisible();
    await page.getByLabel("Átvevő szerv").fill("Egyházmegyei fegyelmi bizottság");
    await page.getByTestId("handover-submit").click();
    await expect(page.getByText("Az ügy átadásra került")).toBeVisible();
    await expect(page.getByTestId("reply-form")).toHaveCount(0);
    await expect(page.getByTestId("read-entry").first()).toBeVisible();

    // The code holder sees the answer, and can no longer write.
    await switchPersona(page, "iroda");
    await openThread(page, reference, code);
    await expect(page.getByTestId("message").filter({ hasText: "foglalkozunk" })).toHaveAttribute(
      "data-from",
      "handler",
    );
    await expect(page.getByTestId("reply-form")).toHaveCount(0);
    await axe(page);
    await page.getByTestId("anonymous-leave").click();
    await expect(page).toHaveURL(/\/munkater\/hr\/nevtelen$/);
  });

  test("nobody outside the scope can find or open it", async ({ page }) => {
    const { reference } = await submitAnonymous(page, "Fiktív zárt teszt");
    await switchPersona(page, "bizalmas");
    await page.goto("/munkater/hr/bizalmas");
    const href = (await page
      .locator(`[data-testid="confidential-row"][data-reference="${reference}"]`)
      .getByRole("link")
      .getAttribute("href")) as string;

    for (const persona of ["hr", "vezeto", "iroda", "onkentes"] as const) {
      await switchPersona(page, persona);
      expect((await page.goto(href))?.status(), persona).toBe(404);
      expect((await page.goto("/munkater/hr/bizalmas"))?.status(), persona).toBe(404);
      await page.goto("/munkater/hr");
      await expect(page.getByTestId("link-confidential")).toHaveCount(0);
    }
    // Platform support (impersonation) gets no access either.
    await switchPersona(page, "uzemelteto");
    await page.goto(href);
    await expect(page.getByTestId("hr-ticket")).toHaveCount(0);
    await expect(page.getByTestId("hr-gate")).toHaveCount(0);
  });
});

test.describe("Bizalmas bejelentések module switch (D-25, D-74)", () => {
  test("off: categories not offered and tickets unreachable for everyone; on: content is back", async ({
    page,
  }) => {
    await as(page, "bizalmas", "/munkater/hr/bizalmas");
    const href = (await page
      .getByTestId("confidential-row")
      .first()
      .getByRole("link")
      .getAttribute("href")) as string;

    const toggle = async (on: boolean) => {
      await page.goto("/munkater/weboldal/modulok");
      const box = page.getByLabel("Bizalmas bejelentések", { exact: true });
      if (on) await box.check();
      else await box.uncheck();
      await page.getByTestId("form-submit").click();
      await expect(page).toHaveURL(/modulok\?mentve=1/);
    };

    await switchPersona(page, "tulajdonos");
    await toggle(false);

    for (const persona of ["bizalmas", "hr", "vezeto", "iroda"] as const) {
      await switchPersona(page, persona);
      expect((await page.goto(href))?.status(), persona).toBe(404);
      expect((await page.goto("/munkater/hr/bizalmas"))?.status(), persona).toBe(404);
      expect((await page.goto("/munkater/hr/nevtelen"))?.status() ?? 200, persona).toBeLessThan(
        500,
      );
    }
    await switchPersona(page, "iroda");
    await page.goto("/munkater/hr/uj");
    await expect(page.getByRole("link", { name: "Bizalmas bejelentés" })).toHaveCount(0);

    await switchPersona(page, "tulajdonos");
    await toggle(true);
    await switchPersona(page, "bizalmas");
    await page.goto(href);
    await expect(page.getByTestId("hr-gate")).toBeVisible();
  });
});
