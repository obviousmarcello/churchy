import { describe, expect, it } from "vitest";
import {
  escapeHtml,
  loginButtonSnippet,
  loginLinkSnippet,
  loginUrl,
  LOGIN_BUTTON_STYLE,
} from "./login-link";

describe("login link", () => {
  it("is the Munkatér entry of the church's app host", () => {
    expect(loginUrl("felsoliget")).toBe("https://felsoliget.churchy.hu/munkater");
    expect(loginUrl("felsoliget", "app.example.test")).toBe(
      "https://felsoliget.app.example.test/munkater",
    );
  });

  it("builds a plain link", () => {
    expect(loginLinkSnippet("https://a.churchy.hu/munkater", "Belépés a Munkatérbe")).toBe(
      '<a href="https://a.churchy.hu/munkater">Belépés a Munkatérbe</a>',
    );
  });

  it("builds a button that carries its own colours and font, with no script or tracking", () => {
    const html = loginButtonSnippet("https://a.churchy.hu/munkater", "Belépés a Munkatérbe");
    expect(html).toContain(`style="${LOGIN_BUTTON_STYLE}"`);
    // The text colour, the background and the font are spelled out: nothing comes from our CSS.
    expect(LOGIN_BUTTON_STYLE).toMatch(/background-color:#[0-9a-f]{6}/);
    expect(LOGIN_BUTTON_STYLE).toMatch(/(^|;)color:#[0-9a-f]{6}/);
    expect(LOGIN_BUTTON_STYLE.split(";").some((rule) => rule.startsWith("font-"))).toBe(true);
    expect(html).not.toMatch(/<script|onclick|class=|\?utm_|\?ref=/i);
    expect(html.startsWith("<a href=")).toBe(true);
    expect(html.endsWith(">Belépés a Munkatérbe</a>")).toBe(true);
  });

  it("escapes what it puts into the markup", () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
    expect(loginLinkSnippet('https://x/"><script>', "<b>")).toBe(
      '<a href="https://x/&quot;&gt;&lt;script&gt;">&lt;b&gt;</a>',
    );
  });
});
