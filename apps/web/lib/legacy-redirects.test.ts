import { describe, expect, it } from "vitest";
import { ADMIN_REDIRECTS, EVENT_REDIRECTS, LEGACY_REDIRECTS } from "./legacy-redirects";

/**
 * Next matches a `source` pattern with `:param` and `:path*` segments; this does the same for these
 * simple rules (`:path*` is zero or more trailing segments).
 */
function resolve(path: string): string | null {
  for (const rule of LEGACY_REDIRECTS) {
    const names: string[] = [];
    const source = rule.source
      .replace(/\/:path\*/, () => {
        names.push("path");
        return "(?:/(.*))?";
      })
      .replace(/:([a-z]+)/g, (_, name: string) => {
        names.push(name);
        return "([^/]+)";
      });
    const match = new RegExp(`^${source}/?$`).exec(path);
    if (match) {
      return rule.destination
        .replace(/\/:path\*/, () => {
          const rest = match[names.indexOf("path") + 1];
          return rest ? `/${rest}` : "";
        })
        .replace(/:([a-z]+)/g, (_, name: string) => match[names.indexOf(name) + 1]!);
    }
  }
  return null;
}

describe("legacy redirects of the merged Események section", () => {
  it("are all permanent (308)", () => {
    expect(LEGACY_REDIRECTS.length).toBeGreaterThan(0);
    expect(LEGACY_REDIRECTS.every((r) => r.permanent)).toBe(true);
  });

  it("send every old /admin/esemenyek URL to its place under /munkater/esemenyek", () => {
    expect(resolve("/admin/esemenyek")).toBe("/munkater/esemenyek");
    expect(resolve("/admin/esemenyek/uj")).toBe("/munkater/esemenyek/uj");
    expect(resolve("/admin/esemenyek/abc-123")).toBe("/munkater/esemenyek/abc-123/szerkesztes");
    expect(resolve("/admin/esemenyek/abc-123/elonezet")).toBe(
      "/munkater/esemenyek/abc-123/elonezet",
    );
  });

  it("keeps the fixed `uj` before the `:id` rule", () => {
    const sources = EVENT_REDIRECTS.map((r) => r.source);
    expect(sources.indexOf("/admin/esemenyek/uj")).toBeLessThan(
      sources.indexOf("/admin/esemenyek/:id"),
    );
  });

  it("leaves unknown URLs alone", () => {
    expect(resolve("/admin/nincs-ilyen")).toBeNull();
    expect(resolve("/munkater/weboldal")).toBeNull();
  });
});

describe("legacy redirects of the former /admin area", () => {
  const cases: [string, string][] = [
    ["/admin", "/munkater/weboldal"],
    ["/admin/hirdetesek", "/munkater/weboldal/hirdetesek"],
    ["/admin/hirdetesek/uj", "/munkater/weboldal/hirdetesek/uj"],
    ["/admin/hirdetesek/a1/elonezet", "/munkater/weboldal/hirdetesek/a1/elonezet"],
    ["/admin/hirek/h1", "/munkater/weboldal/hirek/h1"],
    ["/admin/oldalak/o1/elonezet", "/munkater/weboldal/oldalak/o1/elonezet"],
    ["/admin/rend/kivetel", "/munkater/weboldal/rend/kivetel"],
    ["/admin/helyszinek/uj", "/munkater/weboldal/helyszinek/uj"],
    ["/admin/munkatarsak/m1", "/munkater/weboldal/munkatarsak/m1"],
    ["/admin/kerelmek/urlapok/teszt", "/munkater/weboldal/kerelmek/urlapok/teszt"],
    ["/admin/megjelenes/kifejezesek", "/munkater/weboldal/megjelenes/kifejezesek"],
    ["/admin/modulok", "/munkater/weboldal/modulok"],
    ["/admin/felhasznalok/u1", "/munkater/beallitasok/felhasznalok/u1"],
    ["/admin/csomag", "/munkater/beallitasok/csomag"],
    [
      "/admin/szamlazas/fizetes/p1/visszaigazolas",
      "/munkater/beallitasok/szamlazas/fizetes/p1/visszaigazolas",
    ],
    ["/admin/domain", "/munkater/beallitasok/domain"],
    ["/admin/egyhazmegye", "/munkater/beallitasok/egyhazmegye"],
    ["/admin/inditas", "/munkater/beallitasok/inditas"],
    ["/admin/termek/blokkok/b1", "/munkater/beallitasok/termek/blokkok/b1"],
    ["/admin/termek/uj", "/munkater/beallitasok/termek/uj"],
  ];

  it.each(cases)("sends %s to %s", (from, to) => {
    expect(resolve(from)).toBe(to);
  });

  it("is permanent and ends under /munkater", () => {
    expect(ADMIN_REDIRECTS.every((r) => r.permanent)).toBe(true);
    expect(ADMIN_REDIRECTS.every((r) => r.destination.startsWith("/munkater/"))).toBe(true);
  });

  it("lists the events rules (more specific) before the section rules", () => {
    const sources = LEGACY_REDIRECTS.map((r) => r.source);
    expect(sources.indexOf("/admin/esemenyek/:id")).toBeLessThan(sources.indexOf("/admin"));
  });
});
