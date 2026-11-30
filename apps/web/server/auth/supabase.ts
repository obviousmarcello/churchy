import "server-only";

import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import type { SessionTokens } from "./cookies";

/**
 * The calls Churchy makes to Supabase Auth (SDD §3 "Auth", D-04), behind one small interface so
 * the sign-in logic (`./service.ts`) is tested against a fake. All calls are server-side with the
 * publishable key; the browser never talks to Supabase Auth and never sees a token (the session
 * cookie is `HttpOnly`). The admin call (removing a lost authenticator after a recovery code)
 * needs the secret key and is only made on the server.
 */

export type AuthLevel = "aal1" | "aal2";

export interface AuthSession extends SessionTokens {
  readonly userId: string;
  readonly email: string;
  /** `aal2` once a second factor was verified in this session. */
  readonly level: AuthLevel;
}

export interface AuthUser {
  readonly id: string;
  readonly email: string;
  /** Verified TOTP factors. */
  readonly totpFactorIds: readonly string[];
}

export interface TotpEnrollment {
  readonly factorId: string;
  /** `otpauth://…` URI (shown as a QR code) and the secret for typing in by hand. */
  readonly uri: string;
  readonly secret: string;
  /** The QR code of `uri` as an SVG data URI, rendered by Supabase. */
  readonly qrSvg: string;
}

/** Which e-mail link was opened: a magic link or a password reset. */
export type EmailLinkType = "email" | "recovery";

export interface SupabaseAuthApi {
  signInWithPassword(email: string, password: string): Promise<AuthSession | null>;
  /** Sends a magic link (existing accounts only); never says whether the account exists. */
  sendMagicLink(email: string, redirectTo: string): Promise<void>;
  sendPasswordReset(email: string, redirectTo: string): Promise<void>;
  /** Exchanges the `token_hash` of an e-mail link for a session; `null`: expired or used. */
  verifyEmailLink(tokenHash: string, type: EmailLinkType): Promise<AuthSession | null>;
  refresh(refreshToken: string): Promise<AuthSession | null>;
  /**
   * The user behind an access token, checked by the Auth server (so a revoked session is refused
   * on the next request), or `null`.
   */
  getUser(accessToken: string): Promise<AuthUser | null>;
  updatePassword(tokens: SessionTokens, password: string): Promise<boolean>;
  /** `local`: this session; `global`: every session of the user ("log out all devices"). */
  signOut(accessToken: string, scope: "local" | "global" | "others"): Promise<void>;
  enrollTotp(tokens: SessionTokens, issuer: string): Promise<TotpEnrollment | null>;
  /** Verifies a TOTP code; returns the upgraded (`aal2`) session, or `null` on a wrong code. */
  verifyTotp(tokens: SessionTokens, factorId: string, code: string): Promise<AuthSession | null>;
  /** Removes all TOTP factors of a user (admin; after a recovery code). */
  removeTotpFactors(userId: string): Promise<boolean>;
}

/** The assurance level claim of a Supabase access token (not verified: `getUser()` does that). */
export function tokenLevel(accessToken: string): AuthLevel {
  try {
    const payload = JSON.parse(
      Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8"),
    ) as { aal?: unknown };
    return payload.aal === "aal2" ? "aal2" : "aal1";
  } catch {
    return "aal1";
  }
}

export function toAuthSession(session: Session | null): AuthSession | null {
  if (!session?.access_token || !session.refresh_token || !session.user) return null;
  const expiresAt = session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in;
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt,
    userId: session.user.id,
    email: session.user.email ?? "",
    level: tokenLevel(session.access_token),
  };
}

export interface SupabaseAuthEnv {
  readonly url: string;
  readonly publishableKey: string;
  /** Secret (service) key, only for the admin call; optional. */
  readonly secretKey?: string | undefined;
}

const clientOptions = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
} as const;

export function createSupabaseAuthApi(env: SupabaseAuthEnv): SupabaseAuthApi {
  const anon = (): SupabaseClient => createClient(env.url, env.publishableKey, clientOptions);
  /** A client holding the user's session (in memory, this call only). */
  const asUser = async (tokens: SessionTokens): Promise<SupabaseClient | null> => {
    const client = anon();
    const { error } = await client.auth.setSession({
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
    });
    return error ? null : client;
  };

  return {
    async signInWithPassword(email, password) {
      const { data, error } = await anon().auth.signInWithPassword({ email, password });
      return error ? null : toAuthSession(data.session);
    },

    async sendMagicLink(email, redirectTo) {
      // Errors (unknown address, provider limits) are not shown: the answer is always the same.
      await anon().auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
      });
    },

    async sendPasswordReset(email, redirectTo) {
      await anon().auth.resetPasswordForEmail(email, { redirectTo });
    },

    async verifyEmailLink(tokenHash, type) {
      const { data, error } = await anon().auth.verifyOtp({ token_hash: tokenHash, type });
      return error ? null : toAuthSession(data.session);
    },

    async refresh(refreshToken) {
      const { data, error } = await anon().auth.refreshSession({ refresh_token: refreshToken });
      return error ? null : toAuthSession(data.session);
    },

    async getUser(accessToken) {
      const { data, error } = await anon().auth.getUser(accessToken);
      if (error || !data.user) return null;
      const factors = data.user.factors ?? [];
      return {
        id: data.user.id,
        email: data.user.email ?? "",
        totpFactorIds: factors
          .filter((f) => f.factor_type === "totp" && f.status === "verified")
          .map((f) => f.id),
      };
    },

    async updatePassword(tokens, password) {
      const client = await asUser(tokens);
      if (client === null) return false;
      const { error } = await client.auth.updateUser({ password });
      return !error;
    },

    async signOut(accessToken, scope) {
      await anon().auth.admin.signOut(accessToken, scope);
    },

    async enrollTotp(tokens, issuer) {
      const client = await asUser(tokens);
      if (client === null) return null;
      const { data, error } = await client.auth.mfa.enroll({
        factorType: "totp",
        issuer,
        friendlyName: `${issuer} ${new Date().toISOString().slice(0, 10)}`,
      });
      if (error || data.type !== "totp") return null;
      return {
        factorId: data.id,
        uri: data.totp.uri,
        secret: data.totp.secret,
        qrSvg: data.totp.qr_code,
      };
    },

    async verifyTotp(tokens, factorId, code) {
      const client = await asUser(tokens);
      if (client === null) return null;
      const { data, error } = await client.auth.mfa.challengeAndVerify({ factorId, code });
      if (error || !data) return null;
      return toAuthSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_in: data.expires_in,
        token_type: data.token_type,
        user: data.user,
      } as Session);
    },

    async removeTotpFactors(userId) {
      if (!env.secretKey) return false;
      const admin = createClient(env.url, env.secretKey, clientOptions).auth.admin.mfa;
      const { data, error } = await admin.listFactors({ userId });
      if (error) return false;
      for (const factor of data.factors.filter((f) => f.factor_type === "totp")) {
        const res = await admin.deleteFactor({ userId, id: factor.id });
        if (res.error) return false;
      }
      return true;
    },
  };
}
