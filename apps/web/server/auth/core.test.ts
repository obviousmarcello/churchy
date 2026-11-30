import { describe, expect, it } from "vitest";
import {
  decodeSessionCookie,
  encodeSessionCookie,
  needsRefresh,
  sessionCookieOptions,
  type SessionTokens,
} from "./cookies";
import { encodeContextCookie, parseContextCookie, resolveContext } from "./context";
import { sessionHostAllowed } from "./hosts";
import {
  RECOVERY_CODE_COUNT,
  findRecoveryCode,
  generateRecoveryCodes,
  hashRecoveryCode,
  normalizeRecoveryCode,
  verifyRecoveryCode,
} from "./recovery-codes";

const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const O1 = "33333333-3333-4333-8333-333333333333";

describe("session cookie", () => {
  const tokens: SessionTokens = {
    accessToken: "eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl",
    refreshToken: "r3fr3sh-t0k3n",
    expiresAt: 1_800_000_000,
  };

  it("is HttpOnly, SameSite=Lax, host-only and lives 30 days", () => {
    const options = sessionCookieOptions(true);
    expect(options).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
    expect(options).not.toHaveProperty("domain");
  });

  it("round-trips the tokens", () => {
    expect(decodeSessionCookie(encodeSessionCookie(tokens))).toEqual(tokens);
  });

  it("rejects missing, malformed or tampered values", () => {
    expect(decodeSessionCookie(undefined)).toBeNull();
    expect(decodeSessionCookie("")).toBeNull();
    expect(decodeSessionCookie("not base64 json")).toBeNull();
    const bad = Buffer.from(JSON.stringify({ a: "x y", r: "r3fr3sh-t0k3n", e: 1 })).toString(
      "base64url",
    );
    expect(decodeSessionCookie(bad)).toBeNull();
  });

  it("asks for a refresh shortly before the access token expires", () => {
    expect(needsRefresh(tokens, tokens.expiresAt - 600)).toBe(false);
    expect(needsRefresh(tokens, tokens.expiresAt - 60)).toBe(true);
    expect(needsRefresh(tokens, tokens.expiresAt + 1)).toBe(true);
  });
});

describe("sessionHostAllowed", () => {
  const env = { APP_BASE_DOMAIN: "churchy.hu", PUBLIC_BASE_DOMAIN: "templom.hu" };

  it("allows one-label app hosts", () => {
    expect(sessionHostAllowed("szent-anna.churchy.hu", env)).toBe(true);
    expect(sessionHostAllowed("Platform.Churchy.hu:443", env)).toBe(true);
  });

  it("never allows public hosts, the bare base domain or nested labels", () => {
    expect(sessionHostAllowed("szent-anna.templom.hu", env)).toBe(false);
    expect(sessionHostAllowed("templom.hu", env)).toBe(false);
    expect(sessionHostAllowed("www.szentanna-plebania.hu", env)).toBe(false);
    expect(sessionHostAllowed("churchy.hu", env)).toBe(false);
    expect(sessionHostAllowed("a.b.churchy.hu", env)).toBe(false);
    expect(sessionHostAllowed("churchy.hu.evil.example", env)).toBe(false);
    expect(sessionHostAllowed(null, env)).toBe(false);
  });

  it("allows exactly the listed staging hosts, but never a public one", () => {
    const staging = { ...env, AUTH_ALLOWED_HOSTS: "localhost, churchy-web-git-uat.vercel.app" };
    expect(sessionHostAllowed("localhost:3000", staging)).toBe(true);
    expect(sessionHostAllowed("churchy-web-git-uat.vercel.app", staging)).toBe(true);
    expect(sessionHostAllowed("churchy-web-git-dev.vercel.app", staging)).toBe(false);
    expect(
      sessionHostAllowed("x.templom.hu", { ...staging, AUTH_ALLOWED_HOSTS: "x.templom.hu" }),
    ).toBe(false);
  });
});

describe("session context", () => {
  const both = { tenantIds: [T1, T2], orgIds: [O1] };

  it("parses and encodes the context cookie", () => {
    expect(parseContextCookie(`t:${T1}`)).toEqual({ kind: "tenant", tenantId: T1 });
    expect(parseContextCookie(`o:${O1}`)).toEqual({ kind: "org", orgId: O1 });
    expect(parseContextCookie("t:nope")).toBeNull();
    expect(parseContextCookie(`x:${T1}`)).toBeNull();
    expect(encodeContextCookie({ kind: "org", orgId: O1 })).toBe(`o:${O1}`);
  });

  it("is always exactly one of tenant or org", () => {
    for (const ctx of [
      resolveContext(both, null, { kind: "tenant", tenantId: T2 }),
      resolveContext(both, null, { kind: "org", orgId: O1 }),
      resolveContext({ tenantIds: [T1], orgIds: [] }, null, null),
    ]) {
      expect(ctx).not.toBeNull();
      const keys = Object.keys(ctx!);
      expect(keys.includes("tenantId") !== keys.includes("orgId")).toBe(true);
    }
  });

  it("lets the host decide, without falling back to another context", () => {
    expect(
      resolveContext(both, { kind: "tenant", tenantId: T1 }, { kind: "org", orgId: O1 }),
    ).toEqual({ kind: "tenant", tenantId: T1 });
    expect(
      resolveContext({ tenantIds: [T2], orgIds: [] }, { kind: "tenant", tenantId: T1 }, null),
    ).toBeNull();
  });

  it("ignores a chosen context the person no longer holds", () => {
    expect(
      resolveContext({ tenantIds: [T1], orgIds: [] }, null, { kind: "org", orgId: O1 }),
    ).toEqual({ kind: "tenant", tenantId: T1 });
  });

  it("does not pick for a person with several contexts until they choose", () => {
    expect(resolveContext(both, null, null)).toBeNull();
  });
});

describe("recovery codes", () => {
  it("generates 10 distinct, well-formed codes", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(RECOVERY_CODE_COUNT);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });

  it("normalizes case, spaces and dashes and rejects look-alikes", () => {
    expect(normalizeRecoveryCode(" abcd efgh-jkmn ")).toBe("ABCDEFGHJKMN");
    expect(normalizeRecoveryCode("ABCD-EFGH-JKM0")).toBeNull();
    expect(normalizeRecoveryCode("ABCD")).toBeNull();
  });

  it("stores only a salted hash and verifies the code", async () => {
    const [code] = generateRecoveryCodes(1);
    const stored = await hashRecoveryCode(code!);
    expect(stored).not.toContain(code!.replaceAll("-", ""));
    expect(stored).not.toBe(await hashRecoveryCode(code!));
    expect(await verifyRecoveryCode(code!.toLowerCase(), stored)).toBe(true);
    expect(await verifyRecoveryCode("ABCD-EFGH-JKMN", stored)).toBe(false);
  });

  it("finds which stored code matched", async () => {
    const codes = generateRecoveryCodes(3);
    const stored = await Promise.all(codes.map((c) => hashRecoveryCode(c)));
    expect(await findRecoveryCode(codes[2]!, stored)).toBe(2);
    expect(await findRecoveryCode("ABCD-EFGH-JKMN", stored)).toBe(-1);
    expect(await findRecoveryCode("garbage", stored)).toBe(-1);
  });
});
