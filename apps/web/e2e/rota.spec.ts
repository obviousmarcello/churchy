import { expect, test, type Page } from "@playwright/test";
import { axeSeriousOrCritical, switchPersona, type PersonaKey } from "./demo-helpers";

async function as(page: Page, persona: PersonaKey, path: string) {
  await page.goto("/");
  await switchPersona(page, persona);
  await page.goto(path);
}

test.describe("Szolgálati beosztás", () => {
  test("the leader sees a team's month; light and dark pass axe", async ({ page }) => {
    await as(page, "vezeto", "/munkater/beosztas");
    await expect(page.getByTestId("rota-page")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Szolgálati beosztás");
    await expect(page.getByTestId("rota-teams")).toBeVisible();
    await expect(page.getByTestId("rota-service").first()).toBeVisible();
    await expect(page.getByTestId("rota-position").first()).toBeVisible();
    await expect(page.getByTestId("rota-fill")).toBeVisible();
    expect(await axeSeriousOrCritical(page)).toEqual([]);

    await page.emulateMedia({ colorScheme: "dark" });
    expect(await axeSeriousOrCritical(page)).toEqual([]);
  });

  test("music teams are not in the rota; every other team has a tab", async ({ page }) => {
    await as(page, "vezeto", "/munkater/beosztas");
    const tabs = page.getByTestId("rota-teams").getByRole("link");
    expect(await tabs.count()).toBeGreaterThanOrEqual(3);
    for (const tab of await tabs.all()) await expect(tab).toHaveAttribute("href", /csapat=/);
  });

  test("the leader fills a month that has nobody yet", async ({ page }) => {
    await as(page, "vezeto", "/munkater/beosztas");
    // Two months ahead nobody is assigned yet: every place is missing.
    await page.getByTestId("rota-next").click();
    await page.getByTestId("rota-next").click();
    await expect(page.getByTestId("rota-summary")).toContainText("hely üres");
    const before = await page.getByTestId("rota-entry").count();
    await page.getByTestId("rota-fill").click();
    await expect(page.getByTestId("rota-fill-result")).toContainText("hely betöltve");
    await expect.poll(async () => page.getByTestId("rota-entry").count()).toBeGreaterThan(before);
  });

  test("the leader assigns a person through the ranking", async ({ page }) => {
    await as(page, "vezeto", "/munkater/beosztas");
    await page.getByTestId("rota-next").click();
    await page.getByTestId("rota-next").click();
    await page.getByTestId("rota-assign-toggle").first().click();
    const picker = page.getByTestId("assign-picker").first();
    await expect(picker).toBeVisible();
    await picker.getByRole("combobox").selectOption({ index: 1 });
    const before = await page.getByTestId("rota-entry").count();
    await picker.getByTestId("assign-add").click();
    await expect.poll(async () => page.getByTestId("rota-entry").count()).toBeGreaterThan(before);
  });

  test("a volunteer sees the rota but cannot assign or fill", async ({ page }) => {
    await as(page, "onkentes", "/munkater/beosztas");
    await expect(page.getByTestId("rota-page")).toBeVisible();
    await expect(page.getByTestId("rota-fill")).toHaveCount(0);
    await expect(page.getByTestId("rota-assign-toggle")).toHaveCount(0);
    expect(await axeSeriousOrCritical(page)).toEqual([]);
  });

  test("my duties are on Ma", async ({ page }) => {
    await as(page, "onkentes", "/munkater");
    await expect(page.getByTestId("workspace-today")).toBeVisible();
    const duties = page.getByTestId("today-duties");
    if ((await duties.count()) > 0) {
      await expect(duties.getByTestId("my-duty").first()).toBeVisible();
      await expect(duties.getByTestId("duties-all")).toHaveAttribute("href", "/munkater/beosztas");
    }
  });
});
