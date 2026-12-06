import { describe, expect, it } from "vitest";
import { EVENT_REDIRECTS, LEGACY_REDIRECTS } from "./legacy-redirects";

/** Next matches a `source` pattern with `:param` segments; this does the same for these simple rules. */
function resolve(path: string): string | null {
  for (const rule of LEGACY_REDIRECTS) {
    const names: string[] = [];
    const source = rule.source.replace(/:([a-z]+)/g, (_, name: string) => {
      names.push(name);
      return "([^/]+)";
    });
    const match = new RegExp(`^${source}/?$`).exec(path);
    if (match) {
      return rule.destination.replace(
        /:([a-z]+)/g,
        (_, name: string) => match[names.indexOf(name) + 1]!,
      );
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

  it("leaves other admin URLs alone", () => {
    expect(resolve("/admin/hirek")).toBeNull();
  });
});
