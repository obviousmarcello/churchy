import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { ForbiddenError, UnauthorizedError } from "@/server/music/errors";
import { songpraiseResponse } from "./respond";

describe("songpraiseResponse", () => {
  it("sends the data as private JSON", async () => {
    const response = await songpraiseResponse(async () => [{ id: "a" }]);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual([{ id: "a" }]);
  });

  it("sends null for a missing song", async () => {
    const response = await songpraiseResponse(async () => null);
    expect(await response.json()).toBeNull();
  });

  it("maps sign-in and permission errors", async () => {
    const unauthorized = await songpraiseResponse(async () => {
      throw new UnauthorizedError();
    });
    const forbidden = await songpraiseResponse(async () => {
      throw new ForbiddenError();
    });
    expect([unauthorized.status, forbidden.status]).toEqual([401, 403]);
  });

  it("answers 502 when SongPraise fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await songpraiseResponse(async () => {
      throw new Error("[songpraise] languages failed: 500");
    });
    expect(response.status).toBe(502);
    log.mockRestore();
  });
});
