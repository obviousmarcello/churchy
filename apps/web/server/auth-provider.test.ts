import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const supabase = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signInWithOtp: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  signOut: vi.fn(),
  getAuthenticatorAssuranceLevel: vi.fn(),
}));

vi.mock("@/server/supabase-auth", () => ({
  getSupabaseSession: vi.fn(),
  appOrigin: async () => "https://app.example.test",
  createSupabaseServerClient: async () => ({
    auth: {
      signInWithPassword: supabase.signInWithPassword,
      signInWithOtp: supabase.signInWithOtp,
      exchangeCodeForSession: supabase.exchangeCodeForSession,
      signOut: supabase.signOut,
      mfa: { getAuthenticatorAssuranceLevel: supabase.getAuthenticatorAssuranceLevel },
    },
  }),
}));

const account = vi.hoisted(() => ({
  value: null as unknown,
}));
vi.mock("@/server/session", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  accountForSupabaseUser: async () => account.value,
}));

import { MFA_PATH, OPERATOR_HOME, getAuthProvider } from "./auth";

const REAL = { SUPABASE_URL: "https://project.example.test", SUPABASE_PUBLISHABLE_KEY: "pk" };

const operator = { actor: { kind: "platform", userId: "u" }, mfaRequired: true, tenantId: null };

afterEach(() => vi.unstubAllEnvs());

describe("getAuthProvider (selection)", () => {
  it("uses the Supabase provider outside demo mode when both variables are set", () => {
    expect(getAuthProvider({ ...REAL }).available()).toBe(true);
  });

  it("is unavailable outside demo mode without Supabase configuration", () => {
    expect(getAuthProvider({}).available()).toBe(false);
    expect(getAuthProvider({ SUPABASE_URL: REAL.SUPABASE_URL }).available()).toBe(false);
  });

  it("keeps the mock provider in demo mode, even with Supabase variables", async () => {
    vi.stubEnv("DEMO_MODE", "1"); // the mock provider reads the process environment
    const provider = getAuthProvider({ ...REAL, DEMO_MODE: "1" });
    expect(provider.available()).toBe(true);
    expect(await provider.completeMagicLink("code-code-code")).toBeNull(); // mock: no links
    expect(supabase.signInWithPassword).not.toHaveBeenCalled();
  });
});

describe("Supabase provider", () => {
  const provider = getAuthProvider({ ...REAL });

  it("sends a platform operator to the second step first, then to the console", async () => {
    supabase.signInWithPassword.mockResolvedValue({ data: { user: { id: "u" } }, error: null });
    account.value = operator;
    supabase.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal1", nextLevel: "aal1" },
    });
    expect(await provider.signIn({ email: "a@example.test", password: "x" })).toEqual({
      ok: true,
      destination: MFA_PATH,
    });
    supabase.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal2", nextLevel: "aal2" },
    });
    expect(await provider.signIn({ email: "a@example.test", password: "x" })).toEqual({
      ok: true,
      destination: OPERATOR_HOME,
    });
  });

  it("answers the same for a wrong password and for a person without an account here", async () => {
    supabase.signInWithPassword.mockResolvedValue({ data: { user: null }, error: new Error("x") });
    const wrong = await provider.signIn({ email: "a@example.test", password: "x" });
    supabase.signInWithPassword.mockResolvedValue({ data: { user: { id: "u" } }, error: null });
    account.value = null;
    const unknown = await provider.signIn({ email: "a@example.test", password: "x" });
    expect(wrong).toEqual({ ok: false, reason: "invalid_credentials" });
    expect(unknown).toEqual(wrong);
    expect(supabase.signOut).toHaveBeenCalled(); // no half-signed-in leftovers
  });

  it("never signs anyone up and never reveals whether the address exists", async () => {
    supabase.signInWithOtp.mockResolvedValue({ error: new Error("Signups not allowed") });
    expect(await provider.requestMagicLink("unknown@example.test")).toEqual({ ok: true });
    expect(supabase.signInWithOtp).toHaveBeenCalledWith({
      email: "unknown@example.test",
      options: {
        shouldCreateUser: false,
        emailRedirectTo: "https://app.example.test/belepes/megerosites",
      },
    });
  });

  it("exchanges the callback code and refuses an invalid one", async () => {
    supabase.exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: "u" } },
      error: null,
    });
    account.value = operator;
    supabase.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal1", nextLevel: "aal1" },
    });
    expect(await provider.completeMagicLink("good-code-123")).toEqual({ destination: MFA_PATH });
    supabase.exchangeCodeForSession.mockResolvedValue({ data: { user: null }, error: new Error() });
    expect(await provider.completeMagicLink("bad-code-123")).toBeNull();
  });
});
