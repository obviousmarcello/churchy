import { describe, expect, it, vi } from "vitest";
import { can } from "@churchy/policy";
import { assertDemoModeSafe, demoSafetyProblems } from "@/lib/demo/safety";
import { actorFromSession } from "@/server/session";
import { realAuthEnabled, twoFactorRequiredRoles } from "./config";
import { decodeSessionCookie, encodeSessionCookie, idleTooLong } from "./cookies";
import { refreshSessionCookie, sessionCookieWrite } from "./refresh";
import type { AuthenticatedRequest } from "./resolve";

const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const O1 = "33333333-3333-4333-8333-333333333333";
const U = "44444444-4444-4444-8444-444444444444";

function auth(overrides: Partial<AuthenticatedRequest> = {}): AuthenticatedRequest {
  return {
    user: {
      userId: U,
      email: "kiss.eva@pelda.hu",
      name: "Kiss Éva",
      twoFactorEnabled: false,
      memberships: [
        { tenantId: T1, role: "owner", wsRoles: [], groupIds: [], teamIds: [], roomIds: [] },
        { tenantId: T2, role: "editor", wsRoles: [], groupIds: [], teamIds: [], roomIds: [] },
      ],
      orgMemberships: [
        { orgId: O1, roles: ["orgHrAdmin"], categoryScopes: null, parishScopes: null },
      ],
    },
    level: "aal1",
    hasTwoFactor: false,
    totpFactorIds: [],
    context: { kind: "tenant", tenantId: T1 },
    ...overrides,
  };
}

describe("actorFromSession", () => {
  it("builds a tenant actor from the membership of the session's church only", () => {
    const { actor, block } = actorFromSession(auth(), new Set());
    expect(block).toBeNull();
    expect(actor).toMatchObject({ kind: "tenant", tenantId: T1, userId: U });
    expect(can(actor, "news.create", { tenantId: T1 })).toBe(true);
    // The owner of T1 is nobody in T2: one context per session.
    expect(can(actor, "news.create", { tenantId: T2 })).toBe(false);
  });

  it("never mixes tenant and organization context", () => {
    const org = actorFromSession(auth({ context: { kind: "org", orgId: O1 } }), new Set()).actor;
    expect(org.kind).toBe("org");
    expect(org).not.toHaveProperty("tenantId");
    const tenant = actorFromSession(auth(), new Set()).actor;
    expect(tenant).not.toHaveProperty("orgId");
  });

  it("asks a person with several memberships to choose before acting", () => {
    expect(actorFromSession(auth({ context: null }), new Set())).toEqual({
      actor: { kind: "anonymous" },
      block: "choose_context",
    });
  });

  it("is a visitor when the chosen church is not one of theirs", () => {
    const res = actorFromSession(
      auth({ context: { kind: "tenant", tenantId: "55555555-5555-4555-8555-555555555555" } }),
      new Set(),
    );
    expect(res).toEqual({ actor: { kind: "anonymous" }, block: null });
  });

  it("per-role 2FA flag: blocks until set up, then until a code is entered", () => {
    const required = new Set(["owner"]);
    expect(actorFromSession(auth(), required)).toEqual({
      actor: { kind: "anonymous" },
      block: "two_factor_setup",
    });
    expect(actorFromSession(auth({ hasTwoFactor: true }), required)).toEqual({
      actor: { kind: "anonymous" },
      block: "two_factor_prompt",
    });
    const done = actorFromSession(auth({ hasTwoFactor: true, level: "aal2" }), required);
    expect(done.block).toBeNull();
    expect(done.actor.kind).toBe("tenant");
  });

  it("per-role 2FA flag only affects the listed roles", () => {
    const editorOfT2 = auth({ context: { kind: "tenant", tenantId: T2 } });
    expect(actorFromSession(editorOfT2, new Set(["owner"])).block).toBeNull();
    expect(actorFromSession(editorOfT2, new Set(["editor"])).block).toBe("two_factor_setup");
  });

  it("reads the flag from AUTH_2FA_REQUIRED_ROLES (off by default)", () => {
    expect([...twoFactorRequiredRoles({})]).toEqual([]);
    expect([...twoFactorRequiredRoles({ AUTH_2FA_REQUIRED_ROLES: " owner, admin ,," })]).toEqual([
      "owner",
      "admin",
    ]);
  });
});

describe("real sign-in switch", () => {
  const real = {
    AUTH_PROVIDER: "supabase",
    SUPABASE_URL: "https://x.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
    DATABASE_URL_PLATFORM: "postgres://x",
  };

  it("is an explicit opt-in with complete configuration", () => {
    expect(realAuthEnabled(real)).toBe(true);
    expect(realAuthEnabled({ ...real, AUTH_PROVIDER: "" })).toBe(false);
    expect(realAuthEnabled({ ...real, SUPABASE_PUBLISHABLE_KEY: "" })).toBe(false);
    expect(realAuthEnabled({ ...real, DATABASE_URL_PLATFORM: "" })).toBe(false);
  });

  it("is never on in demo mode, and demo mode refuses to start with it", () => {
    expect(realAuthEnabled({ ...real, DEMO_MODE: "1" })).toBe(false);
    expect(demoSafetyProblems({ DEMO_MODE: "1", AUTH_PROVIDER: "supabase" })).toContainEqual({
      kind: "realAuth",
    });
    expect(() => assertDemoModeSafe({ DEMO_MODE: "1", AUTH_PROVIDER: "supabase" })).toThrow(
      /AUTH_PROVIDER is set/,
    );
    expect(demoSafetyProblems({ DEMO_MODE: "0", AUTH_PROVIDER: "supabase" })).toEqual([]);
  });
});

describe("proxy session refresh", () => {
  const env = { APP_BASE_DOMAIN: "churchy.hu", PUBLIC_BASE_DOMAIN: "templom.hu" };
  const tokens = { accessToken: "at.old.sig", refreshToken: "rt-old-token", expiresAt: 1_000 };
  const fresh = {
    accessToken: "at.new.sig",
    refreshToken: "rt-new-token",
    expiresAt: 5_000,
    userId: U,
    email: "kiss.eva@pelda.hu",
    level: "aal1" as const,
  };

  it("refreshes a token about to expire on an app host", async () => {
    const api = { refresh: vi.fn().mockResolvedValue(fresh) };
    const action = await refreshSessionCookie(
      { host: "szent-anna.churchy.hu", cookie: encodeSessionCookie(tokens), nowS: 950 },
      api,
      env,
    );
    expect(api.refresh).toHaveBeenCalledWith("rt-old-token");
    expect(action.kind).toBe("set");
    expect(decodeSessionCookie((action as { value: string }).value)?.accessToken).toBe(
      "at.new.sig",
    );
  });

  it("leaves a fresh token alone within the activity resolution", async () => {
    const api = { refresh: vi.fn() };
    const action = await refreshSessionCookie(
      {
        host: "szent-anna.churchy.hu",
        cookie: encodeSessionCookie({ ...tokens, seenAt: 80 }),
        nowS: 100,
      },
      api,
      env,
    );
    expect(action).toEqual({ kind: "none" });
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it("idle-timeout hook: the page sees the previous activity, the browser the new one", async () => {
    const api = { refresh: vi.fn().mockResolvedValue(fresh) };
    const idle = { ...tokens, expiresAt: 10_000, seenAt: 100 };
    const quiet = await refreshSessionCookie(
      { host: "szent-anna.churchy.hu", cookie: encodeSessionCookie(idle), nowS: 100 + 31 * 60 },
      api,
      env,
    );
    expect(quiet.kind).toBe("set");
    const set = quiet as { value: string; forward: string | null };
    expect(set.forward).toBeNull(); // the page keeps the browser's cookie (seenAt 100)
    expect(idleTooLong(idle, 100 + 31 * 60, 30 * 60)).toBe(true);
    expect(decodeSessionCookie(set.value)?.seenAt).toBe(100 + 31 * 60);

    // On a token refresh the page gets new tokens but still the previous activity time.
    const refreshed = (await refreshSessionCookie(
      {
        host: "szent-anna.churchy.hu",
        cookie: encodeSessionCookie({ ...tokens, seenAt: 100 }),
        nowS: 990,
      },
      api,
      env,
    )) as { value: string; forward: string };
    expect(decodeSessionCookie(refreshed.forward)).toMatchObject({
      accessToken: "at.new.sig",
      seenAt: 100,
    });
    expect(decodeSessionCookie(refreshed.value)).toMatchObject({
      accessToken: "at.new.sig",
      seenAt: 990,
    });
    expect(idleTooLong({ ...tokens, seenAt: 970 }, 990, 30 * 60)).toBe(false);
  });

  it("drops the cookie when the Auth server refuses the refresh (revoked)", async () => {
    const api = { refresh: vi.fn().mockResolvedValue(null) };
    expect(
      await refreshSessionCookie(
        { host: "szent-anna.churchy.hu", cookie: encodeSessionCookie(tokens), nowS: 990 },
        api,
        env,
      ),
    ).toEqual({ kind: "clear" });
  });

  it("never touches a cookie on a public host", async () => {
    const api = { refresh: vi.fn() };
    for (const host of ["szent-anna.templom.hu", "www.szentanna-plebania.hu"]) {
      expect(
        await refreshSessionCookie(
          { host, cookie: encodeSessionCookie(tokens), nowS: 990 },
          api,
          env,
        ),
      ).toEqual({ kind: "none" });
    }
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it("writes host-only HttpOnly Secure SameSite=Lax cookies (or clears them)", () => {
    const set = sessionCookieWrite({ kind: "set", value: "v", forward: null }, true)!;
    expect(set.options).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
    expect(set.options).not.toHaveProperty("domain");
    expect(sessionCookieWrite({ kind: "clear" }, true)!.options.maxAge).toBe(0);
    expect(sessionCookieWrite({ kind: "none" }, true)).toBeNull();
  });
});
