import { describe, expect, it } from "vitest";
import {
  parseExternalSiteUrl,
  publicSiteDecision,
  publicSiteResponse,
} from "./public-site-redirect";

describe("publicSiteDecision()", () => {
  it("serves the site of a plan with a public site, whatever the external address says", () => {
    expect(publicSiteDecision({ publicSite: true, externalSiteUrl: undefined })).toEqual({
      kind: "serve",
    });
    expect(
      publicSiteDecision({ publicSite: true, externalSiteUrl: "https://example.org" }),
    ).toEqual({ kind: "serve" });
  });

  it("redirects a church without a public site to its own website with a 302", () => {
    expect(
      publicSiteDecision({ publicSite: false, externalSiteUrl: "https://example.org" }),
    ).toEqual({ kind: "redirect", location: "https://example.org", status: 302 });
  });

  it("answers 404 without an address, never the Churchy site", () => {
    expect(publicSiteDecision({ publicSite: false, externalSiteUrl: undefined })).toEqual({
      kind: "notFound",
    });
  });

  it("does not follow an address that is not https (e.g. stale or hand-edited data)", () => {
    for (const bad of ["http://example.org", "javascript:alert(1)", "//example.org", "x"]) {
      expect(publicSiteDecision({ publicSite: false, externalSiteUrl: bad })).toEqual({
        kind: "notFound",
      });
    }
  });
});

describe("publicSiteResponse()", () => {
  it("is a 302 with a location, no body and no cookie", () => {
    const res = publicSiteResponse({
      kind: "redirect",
      location: "https://example.org",
      status: 302,
    });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://example.org");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
  });

  it("is a minimal 404 without Churchy branding and no cookie", async () => {
    const res = publicSiteResponse({ kind: "notFound" });
    expect(res.status).toBe(404);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.text()).toBe("404");
  });
});

describe("parseExternalSiteUrl()", () => {
  it("accepts https addresses and clears on empty input", () => {
    expect(parseExternalSiteUrl(" https://plebania.example.hu/ ")).toEqual({
      ok: true,
      url: "https://plebania.example.hu/",
    });
    expect(parseExternalSiteUrl("   ")).toEqual({ ok: true, url: null });
  });

  it("refuses http, other schemes, credentials and non-URLs", () => {
    for (const bad of [
      "http://example.org",
      "ftp://example.org",
      "javascript:alert(1)",
      "https://user:pass@example.org",
      "example.org",
      "https://",
      `https://example.org/${"a".repeat(300)}`,
    ]) {
      expect(parseExternalSiteUrl(bad), bad).toEqual({ ok: false });
    }
  });
});
