import { expect, test, type Page } from "@playwright/test";
import {
  CHURCHES,
  axeSeriousOrCritical,
  switchContext,
  switchPersona,
  type PersonaKey,
} from "./demo-helpers";

/**
 * The notice board is a Large-plan module (SDD §20.1), and the Baptist demo church is the one on
 * that plan: the persona is picked first (the switcher names follow the first church's terms).
 */
async function as(page: Page, persona: PersonaKey, path: string) {
  await page.goto("/");
  await switchPersona(page, persona);
  await switchContext(page, CHURCHES.baptist);
  await page.goto(path);
}

/** Everybody addressed, asks for a confirmation (demo content of the Baptist church). */
const CONFIRM_POST = "Az adventi alkalmak rendje";
const DRAFT_POST = "Karácsonyi önkéntes beosztás: tervezet";

test.describe("Belső hírek", () => {
  test("the leader sees the board with the read percentage; light and dark pass axe", async ({
    page,
  }) => {
    await as(page, "vezeto", "/munkater/hirek");
    await expect(page.getByTestId("board-page")).toBeVisible();
    await expect(page.getByTestId("board-new-post")).toBeVisible();
    await expect(
      page.getByTestId("board-published").getByTestId("board-post").first(),
    ).toBeVisible();
    await expect(page.getByTestId("board-percent").first()).toContainText("%");
    await expect(page.getByTestId("board-drafts")).toBeVisible();
    expect(await axeSeriousOrCritical(page)).toEqual([]);

    await page.emulateMedia({ colorScheme: "dark" });
    expect(await axeSeriousOrCritical(page)).toEqual([]);
  });

  test("a volunteer reads a post and confirms it", async ({ page }) => {
    await as(page, "onkentes", "/munkater/hirek");
    await expect(page.getByTestId("board-page")).toBeVisible();
    // No writing and no drafts for a volunteer.
    await expect(page.getByTestId("board-new-post")).toHaveCount(0);
    await expect(page.getByTestId("board-drafts")).toHaveCount(0);
    await expect(page.getByTestId("board-percent")).toHaveCount(0);

    const row = page.getByTestId("board-post").filter({ hasText: CONFIRM_POST });
    await expect(row.getByTestId("board-new")).toBeVisible();
    await row.getByRole("link", { name: CONFIRM_POST }).click();

    await expect(page.getByTestId("board-detail")).toBeVisible();
    await expect(page.getByTestId("board-manage")).toHaveCount(0);
    await expect(page.getByTestId("board-report")).toHaveCount(0);
    expect(await axeSeriousOrCritical(page)).toEqual([]);
    await page.getByTestId("board-confirm-button").click();
    await expect(page.getByTestId("board-confirmed")).toBeVisible();

    await page.goto("/munkater/hirek");
    const done = page.getByTestId("board-post").filter({ hasText: CONFIRM_POST });
    await expect(done.getByTestId("board-new")).toHaveCount(0);
    await expect(done.getByTestId("board-to-confirm")).toHaveCount(0);
  });

  test("a draft is only for those who write", async ({ page }) => {
    await as(page, "onkentes", "/munkater/hirek");
    await expect(page.getByText(DRAFT_POST)).toHaveCount(0);
  });

  test("the leader writes a post, publishes it and sees the report", async ({ page }) => {
    await as(page, "vezeto", "/munkater/hirek/uj");
    await expect(page.getByTestId("board-form")).toBeVisible();
    expect(await axeSeriousOrCritical(page)).toEqual([]);

    // No audience: publishing is refused with a message.
    await page
      .getByRole("textbox", { name: "Cím", exact: true })
      .fill("Teszthír a vasárnapi gyűlésről");
    const body = page.getByRole("textbox", { name: "Szöveg" });
    await body.click();
    await page.keyboard.type("Vasárnap a mise után rövid gyűlés lesz a plébániai teremben.");
    await page.getByTestId("form-intent").click();
    await expect(page.getByTestId("form-errors")).toBeVisible();

    await page.getByLabel("Mindenki a munkatérben").check();
    await page.getByLabel("Kérd meg a címzetteket, hogy igazolják vissza az olvasást").check();
    await page.getByTestId("form-intent").click();

    await expect(page.getByTestId("board-detail")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Teszthír a vasárnapi gyűlésről",
    );
    await expect(page.getByTestId("board-report-summary")).toContainText("%");
    await expect(page.getByTestId("board-archive")).toBeVisible();
    await page.getByTestId("board-archive").click();
    await expect(page.getByTestId("board-archive")).toHaveCount(0);
  });
});
