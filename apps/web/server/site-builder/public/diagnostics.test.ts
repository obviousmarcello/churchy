import { describe, expect, it } from "vitest";
import { describeFailure } from "./diagnostics";

describe("describeFailure", () => {
  it("keeps the class, short code, syscall and stack frames, never the message", () => {
    const error = Object.assign(new Error("connect to secret-host.example failed"), {
      code: "EBUSY",
      syscall: "open",
    });
    const out = describeFailure(error);
    expect(out).toMatchObject({ name: "Error", code: "EBUSY", syscall: "open" });
    expect(JSON.stringify(out)).not.toContain("secret-host");
    expect(Array.isArray(out.frames)).toBe(true);
  });

  it("drops long or non-string codes and handles non-errors", () => {
    expect(describeFailure({ code: "x".repeat(40) }).code).toBeUndefined();
    expect(describeFailure(undefined)).toMatchObject({ name: "undefined" });
    expect(describeFailure("boom")).toMatchObject({ name: "string" });
  });
});
