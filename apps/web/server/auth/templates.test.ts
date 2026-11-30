import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** The Supabase Auth e-mail templates kept in the repo (`supabase/templates/`, D-04). */
const read = (name: string) =>
  readFileSync(new URL(`../../../../supabase/templates/${name}`, import.meta.url), "utf8");

describe("Supabase e-mail templates", () => {
  it.each([
    ["magic-link.html", "email"],
    ["recovery.html", "recovery"],
  ])("%s links to the app's landing page with a token hash", (file, type) => {
    const html = read(file);
    expect(html).toContain(`href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=${type}"`);
    // Never Supabase's own verify URL: that would redeem the token on a mere GET.
    expect(html).not.toContain("ConfirmationURL");
    expect(html).toContain('lang="hu"');
    expect(html).toContain("15 percig");
  });

  it.each([
    "magic-link.html",
    "recovery.html",
    "mfa-factor-enrolled.html",
    "password-changed.html",
  ])("%s carries no personal data and uses the informal address", (file) => {
    const html = read(file);
    expect(html).not.toMatch(/\{\{\s*\.(Email|Data|UserMetaData|Phone)/);
    expect(html).not.toMatch(/\b(Ön|Önnek|Önt|kérjük)\b/);
  });
});
