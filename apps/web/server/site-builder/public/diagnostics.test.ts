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

import { describeConnectionString } from "./diagnostics";

describe("describeConnectionString", () => {
  it("reports only the shape, never host, user or password", () => {
    const out = describeConnectionString(
      "postgresql://churchy_platform_login.abcdefgh:s3cretPass@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
    );
    expect(out).toMatchObject({
      hostKind: "pooler",
      port: "5432",
      userIsPlatformLogin: true,
      userHasProjectSuffix: true,
      hasPassword: true,
    });
    const text = JSON.stringify(out);
    expect(text).not.toContain("s3cretPass");
    expect(text).not.toContain("abcdefgh");
    expect(text).not.toContain("aws-0-eu-west-1");
  });

  it("flags the direct host, whitespace and unparsable values", () => {
    expect(
      describeConnectionString("postgresql://u:p@db.abcdefgh.supabase.co:5432/postgres"),
    ).toMatchObject({ hostKind: "direct" });
    expect(describeConnectionString(" postgresql://u:p@h:5432/x\n")).toMatchObject({
      hasWhitespace: true,
    });
    expect(describeConnectionString("not a url")).toMatchObject({ parsed: false });
    expect(describeConnectionString(undefined)).toEqual({ present: false });
  });
});
