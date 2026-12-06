import { chromium } from "@playwright/test";
const B = "http://localhost:3141";
const out = new URL("./", import.meta.url).pathname;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const shot = (n) => page.screenshot({ path: out + n + ".png", fullPage: true });
async function persona(label) {
  await page.getByTestId("demo-menu").locator("summary").click();
  await page.waitForTimeout(800);
  await page
    .getByTestId("demo-persona-switcher")
    .getByRole("button", { name: new RegExp("^" + label) })
    .click();
  await page.waitForTimeout(1500);
}
for (const [slug, n] of [
  ["szent-tivadar", "home-catholic-tabla"],
  ["dunaligeti-reformatus", "home-reformed-tabla"],
  ["dunaligeti-baptista", "home-baptist-ujsag"],
]) {
  await page.goto(`${B}/demo/${slug}`);
  await shot(n);
}
await page.goto(B + "/demo/szent-tivadar");
await persona("Tulajdonos");
await page.goto(B + "/munkater/weboldal/megjelenes");
await page.waitForSelector("[data-theme-option]");
console.log(
  "theme options:",
  await page.locator("[data-theme-option]").evaluateAll((e) => e.map((x) => x.getAttribute("data-theme-option"))),
);
await shot("admin-branding-tabla");
await page.locator('[data-theme-option="ujsag"]').click();
await shot("admin-branding-ujsag");
await page.goto(B + "/demo/szent-tivadar");
await persona("Üzemeltető");
await page.goto(B + "/platform/webhely-epito");
await shot("site-builder");
await page.goto(B + "/fejlesztes/komponensek");
await shot("gallery-tabla");
await page.goto(B + "/fejlesztes/komponensek?theme=ujsag#theme");
await shot("gallery-ujsag");
await browser.close();
