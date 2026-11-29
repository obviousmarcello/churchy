// @vitest-environment node
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

describe("headers of the draft preview and the generated website", () => {
  it("are private, never indexed and carry no Referer for everything under /piszkozat/", async () => {
    const rules = await nextConfig.headers!();
    const rule = rules.find((r) => r.source === "/piszkozat/:path*");
    expect(rule).toBeDefined();
    const headers = Object.fromEntries(rule!.headers.map((h) => [h.key.toLowerCase(), h.value]));
    expect(headers["cache-control"]).toBe("private, no-store");
    expect(headers["x-robots-tag"]).toBe("noindex, nofollow, noarchive");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    // `:path*` covers `/piszkozat/<token>/weboldal/...` at any depth.
  });
});
