import { describe, expect, it } from "vitest";
import {
  blockedHostsFor,
  isBlockedHost,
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

describe("own-host loop prevention", () => {
  const blocked = blockedHostsFor({
    slug: "felsoliget",
    customDomains: ["plebania.example.hu"],
    publicBaseDomain: "pelda.example",
    appBaseDomain: "churchy.hu",
  });

  it("blocks the neutral host, custom domains with their www twin, and the app domain", () => {
    for (const url of [
      "https://felsoliget.pelda.example/",
      "https://plebania.example.hu/",
      "https://www.plebania.example.hu/hirek",
      "https://masik.churchy.hu/munkater",
      "https://churchy.hu/",
      "https://A.B.CHURCHY.HU./x",
    ]) {
      expect(isBlockedHost(url, blocked), url).toBe(true);
    }
  });

  it("allows other hosts and lookalike suffixes", () => {
    for (const url of ["https://example.org", "https://notchurchy.hu", "https://x.pelda.example"]) {
      expect(isBlockedHost(url, blocked), url).toBe(false);
    }
  });

  it("treats an unparseable address as blocked", () => {
    expect(isBlockedHost("nem cím", blocked)).toBe(true);
  });

  it("rejects an own host on save with the own-host reason", () => {
    expect(parseExternalSiteUrl("https://felsoliget.churchy.hu", blocked)).toEqual({
      ok: false,
      reason: "own-host",
    });
    expect(parseExternalSiteUrl("https://example.org", blocked)).toEqual({
      ok: true,
      url: "https://example.org",
    });
  });

  it("falls back to the bare 404 for a stored own-host address", () => {
    expect(
      publicSiteDecision({
        publicSite: false,
        externalSiteUrl: "https://plebania.example.hu/",
        blocked,
      }),
    ).toEqual({ kind: "notFound" });
    expect(
      publicSiteDecision({ publicSite: false, externalSiteUrl: "https://example.org/", blocked }),
    ).toMatchObject({ kind: "redirect" });
  });
});
