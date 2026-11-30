import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { SessionTokens } from "./cookies";
import {
  ATTEMPT_LIMIT,
  attemptKeys,
  openEmailLink,
  passwordSignIn,
  requestEmailLink,
  setNewPassword,
  signOutSession,
  verifySession,
  type AuthDeps,
} from "./service";
import type { AuthSession, EmailLinkType, SupabaseAuthApi } from "./supabase";

const NOW = 1_800_000_000;

/**
 * A small Supabase Auth stand-in with the server behaviour the app relies on: sessions are
 * revocable server-side, e-mail links are single-use and expire after 15 minutes.
 */
function fakeSupabase() {
  const users = new Map<string, { id: string; password: string }>();
  const sessions = new Map<string, { userId: string; email: string }>(); // access token → user
  const links = new Map<
    string,
    { email: string; type: EmailLinkType; expiresAt: number; used: boolean }
  >();
  const sent: { kind: "magic" | "reset"; email: string; redirectTo: string }[] = [];
  let clock = NOW;

  const issue = (email: string): AuthSession => {
    const user = users.get(email)!;
    const accessToken = `at.${randomUUID()}.sig`;
    sessions.set(accessToken, { userId: user.id, email });
    return {
      accessToken,
      refreshToken: `rt-${randomUUID()}`,
      expiresAt: clock + 3600,
      userId: user.id,
      email,
      level: "aal1",
    };
  };
  const mailLink = (kind: "magic" | "reset", email: string, redirectTo: string) => {
    sent.push({ kind, email, redirectTo });
    if (!users.has(email)) return;
    links.set(`hash${randomUUID().replaceAll("-", "")}`, {
      email,
      type: kind === "magic" ? "email" : "recovery",
      expiresAt: clock + 15 * 60,
      used: false,
    });
  };

  const api: SupabaseAuthApi = {
    async signInWithPassword(email, password) {
      return users.get(email)?.password === password ? issue(email) : null;
    },
    async sendMagicLink(email, redirectTo) {
      mailLink("magic", email, redirectTo);
    },
    async sendPasswordReset(email, redirectTo) {
      mailLink("reset", email, redirectTo);
    },
    async verifyEmailLink(tokenHash, type) {
      const link = links.get(tokenHash);
      if (!link || link.used || link.type !== type || clock > link.expiresAt) return null;
      link.used = true;
      return issue(link.email);
    },
    async refresh() {
      return null;
    },
    async getUser(accessToken) {
      const s = sessions.get(accessToken);
      return s ? { id: s.userId, email: s.email, totpFactorIds: [] } : null;
    },
    async updatePassword(tokens, password) {
      const s = sessions.get(tokens.accessToken);
      if (!s) return false;
      users.get(s.email)!.password = password;
      return true;
    },
    async signOut(accessToken, scope) {
      const s = sessions.get(accessToken);
      if (!s) return;
      for (const [token, other] of sessions) {
        if (scope === "global" ? other.userId === s.userId : token === accessToken)
          sessions.delete(token);
      }
    },
    async enrollTotp() {
      return null;
    },
    async verifyTotp() {
      return null;
    },
    async removeTotpFactors() {
      return false;
    },
  };
  return {
    api,
    users,
    links,
    sent,
    advance: (s: number) => (clock += s),
  };
}

/** In-memory twin of `auth_rate_limit_take()` (sliding window per key). */
function memoryLimiter(now: () => number) {
  const hits = new Map<string, number[]>();
  return async (key: string, limit: number, windowSeconds: number) => {
    const t = now();
    const recent = (hits.get(key) ?? []).filter((h) => h > t - windowSeconds);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    hits.set(key, [...recent, t]);
    return true;
  };
}

describe("sign-in service", () => {
  let supabase: ReturnType<typeof fakeSupabase>;
  let deps: AuthDeps;
  let t = NOW;

  beforeEach(() => {
    supabase = fakeSupabase();
    supabase.users.set("kiss.eva@pelda.hu", { id: randomUUID(), password: "Harangláb-2026!" });
    t = NOW;
    deps = { api: supabase.api, takeAttempt: memoryLimiter(() => t), hashSecret: "test-secret" };
  });

  const linkHash = () => [...supabase.links.keys()].at(-1)!;

  it("signs in with the right password only, without revealing which part was wrong", async () => {
    const ok = await passwordSignIn(deps, {
      email: " Kiss.Eva@pelda.hu ",
      password: "Harangláb-2026!",
      ip: "1.2.3.4",
    });
    expect(ok).toMatchObject({ ok: true, session: { email: "kiss.eva@pelda.hu" } });
    for (const email of ["kiss.eva@pelda.hu", "nincs.ilyen@pelda.hu"]) {
      expect(await passwordSignIn(deps, { email, password: "rossz", ip: "1.2.3.4" })).toEqual({
        ok: false,
        reason: "invalid_credentials",
      });
    }
  });

  describe.each(["login", "magic", "reset"] as const)("rate limit: %s", (endpoint) => {
    const attempt = (ip = "1.2.3.4") =>
      endpoint === "login"
        ? passwordSignIn(deps, { email: "kiss.eva@pelda.hu", password: "rossz", ip })
        : requestEmailLink(deps, endpoint, {
            email: "kiss.eva@pelda.hu",
            ip,
            redirectTo: "https://szent-anna.churchy.hu/belepes/link",
          });

    it("refuses the 6th attempt within 15 minutes and allows it again later", async () => {
      for (let i = 0; i < ATTEMPT_LIMIT; i++) {
        expect(await attempt()).not.toEqual({ ok: false, reason: "rate_limited" });
      }
      expect(await attempt()).toEqual({ ok: false, reason: "rate_limited" });
      t += 14 * 60;
      expect(await attempt()).toEqual({ ok: false, reason: "rate_limited" });
      t += 2 * 60;
      expect(await attempt()).not.toEqual({ ok: false, reason: "rate_limited" });
    });

    it("caps one account across many IPs", async () => {
      const results = [];
      for (let i = 0; i < 25; i++) results.push(await attempt(`10.0.0.${i}`));
      expect(results.filter((r) => "reason" in r && r.reason === "rate_limited")).toHaveLength(5);
    });
  });

  it("keys hold hashes, never the address or the IP", () => {
    const keys = attemptKeys("s", "login", "kiss.eva@pelda.hu", "203.0.113.7");
    expect(JSON.stringify(keys)).not.toMatch(/kiss|pelda|203\.0/);
    expect(attemptKeys("s", "login", "KISS.EVA@pelda.hu ", "203.0.113.7")).toEqual(keys);
  });

  it("answers the same for unknown addresses and sends nothing", async () => {
    const redirectTo = "https://szent-anna.churchy.hu/belepes/link";
    expect(
      await requestEmailLink(deps, "magic", { email: "nincs@pelda.hu", ip: "1", redirectTo }),
    ).toEqual({ ok: true });
    expect(
      await requestEmailLink(deps, "magic", { email: "nem cím", ip: "1", redirectTo }),
    ).toEqual({
      ok: true,
    });
    expect(supabase.links.size).toBe(0);
  });

  it("magic link works once and expires after 15 minutes", async () => {
    const redirectTo = "https://szent-anna.churchy.hu/belepes/link";
    await requestEmailLink(deps, "magic", { email: "kiss.eva@pelda.hu", ip: "1", redirectTo });
    const first = linkHash();
    expect(await openEmailLink(deps, { tokenHash: first, type: "email" })).not.toBeNull();
    expect(await openEmailLink(deps, { tokenHash: first, type: "email" })).toBeNull();

    await requestEmailLink(deps, "magic", { email: "kiss.eva@pelda.hu", ip: "1", redirectTo });
    const late = linkHash();
    supabase.advance(15 * 60 + 1);
    expect(await openEmailLink(deps, { tokenHash: late, type: "email" })).toBeNull();
  });

  it("rejects malformed link parameters without calling Supabase", async () => {
    expect(await openEmailLink(deps, { tokenHash: null, type: "email" })).toBeNull();
    expect(await openEmailLink(deps, { tokenHash: "x'; drop", type: "email" })).toBeNull();
    expect(await openEmailLink(deps, { tokenHash: "a".repeat(40), type: "signup" })).toBeNull();
  });

  it("sets a new password only when it passes the rules (breached passwords refused)", async () => {
    await requestEmailLink(deps, "reset", {
      email: "kiss.eva@pelda.hu",
      ip: "1",
      redirectTo: "https://szent-anna.churchy.hu/belepes/uj-jelszo",
    });
    const session = (await openEmailLink(deps, { tokenHash: linkHash(), type: "recovery" }))!;
    expect(
      await setNewPassword(deps, session, { password: "password123", email: session.email }),
    ).toEqual({ ok: false, reason: "breached" });
    expect(
      await setNewPassword(deps, session, { password: "rövid", email: session.email }),
    ).toEqual({ ok: false, reason: "too_short" });
    expect(
      await setNewPassword(deps, session, {
        password: "Kórus-próba szerdán 18:00",
        email: session.email,
      }),
    ).toEqual({ ok: true });
    expect(
      await passwordSignIn(deps, {
        email: "kiss.eva@pelda.hu",
        password: "Kórus-próba szerdán 18:00",
        ip: "9.9.9.9",
      }),
    ).toMatchObject({ ok: true });
  });

  it("log out on all devices invalidates every session on the next request", async () => {
    const sign = async () => {
      const r = await passwordSignIn(deps, {
        email: "kiss.eva@pelda.hu",
        password: "Harangláb-2026!",
        ip: "1.2.3.4",
      });
      return (r as { session: AuthSession }).session;
    };
    const [phone, laptop] = [await sign(), await sign()];
    expect(await verifySession(deps, laptop, "aal1", NOW)).not.toBeNull();
    await signOutSession(deps, phone, true);
    expect(await verifySession(deps, phone, "aal1", NOW)).toBeNull();
    expect(await verifySession(deps, laptop, "aal1", NOW)).toBeNull();
  });

  it("log out on this device keeps the other sessions", async () => {
    const sign = async () =>
      (
        (await passwordSignIn(deps, {
          email: "kiss.eva@pelda.hu",
          password: "Harangláb-2026!",
          ip: "1.2.3.4",
        })) as { session: AuthSession }
      ).session;
    const [phone, laptop] = [await sign(), await sign()];
    await signOutSession(deps, phone, false);
    expect(await verifySession(deps, phone, "aal1", NOW)).toBeNull();
    expect(await verifySession(deps, laptop, "aal1", NOW)).not.toBeNull();
  });

  it("treats an expired access token as signed out (the proxy refreshes before that)", async () => {
    const tokens: SessionTokens = {
      accessToken: "at.x.y",
      refreshToken: "rt-xxxxxxxx",
      expiresAt: NOW,
    };
    expect(await verifySession(deps, tokens, "aal1", NOW)).toBeNull();
  });
});
