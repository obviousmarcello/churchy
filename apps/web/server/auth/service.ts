import { createHmac } from "node:crypto";
import { checkPassword, type PasswordProblem } from "./passwords";
import type { AuthLevel, AuthSession, AuthUser, EmailLinkType, SupabaseAuthApi } from "./supabase";
import type { SessionTokens } from "./cookies";

/**
 * Sign-in rules (D-04), independent of Next.js and of the database driver: everything it needs is
 * passed in, so tests run it against fakes. The route handlers / server actions call it and only
 * deal with cookies and redirects.
 *
 * Rate limits (AC: the 6th attempt within 15 minutes is refused), counted *before* the call to
 * Supabase, per endpoint:
 * - account + client IP: 5 per 15 minutes;
 * - account alone (any IP): 20 per 15 minutes, so a distributed attack on one account is capped too.
 * Keys hold HMACs of the lower-cased e-mail and of the IP, never the values themselves.
 */

export type AttemptKind = "login" | "magic" | "reset" | "second_factor" | "recovery_code";

export const ATTEMPT_LIMIT = 5;
export const ACCOUNT_LIMIT = 20;
export const ATTEMPT_WINDOW_S = 15 * 60;

export interface AuthDeps {
  readonly api: SupabaseAuthApi;
  /** `auth_rate_limit_take()`: counts an attempt, `false` when over the limit. */
  readonly takeAttempt: (key: string, limit: number, windowSeconds: number) => Promise<boolean>;
  /** Secret for the HMACs of rate-limit keys. */
  readonly hashSecret: string;
}

const hmac = (secret: string, value: string): string =>
  createHmac("sha256", secret).update(value).digest("base64url").slice(0, 32);

export function attemptKeys(
  secret: string,
  kind: AttemptKind,
  account: string,
  ip: string,
): { pair: string; account: string } {
  const a = hmac(secret, `account|${account.trim().toLowerCase()}`);
  const i = hmac(secret, `ip|${ip.trim()}`);
  return { pair: `auth:${kind}:a=${a}:i=${i}`, account: `auth:${kind}:a=${a}` };
}

/** Counts one attempt; `false` when the account+IP or the account alone is over its limit. */
export async function allowAttempt(
  deps: AuthDeps,
  kind: AttemptKind,
  account: string,
  ip: string,
): Promise<boolean> {
  const keys = attemptKeys(deps.hashSecret, kind, account, ip);
  if (!(await deps.takeAttempt(keys.pair, ATTEMPT_LIMIT, ATTEMPT_WINDOW_S))) return false;
  return deps.takeAttempt(keys.account, ACCOUNT_LIMIT, ATTEMPT_WINDOW_S);
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}$/;
export const normalizeEmail = (email: string): string | null => {
  const e = email.trim().toLowerCase();
  return EMAIL_RE.test(e) ? e : null;
};

export type PasswordSignInResult =
  | { readonly ok: true; readonly session: AuthSession }
  | { readonly ok: false; readonly reason: "invalid_credentials" | "rate_limited" };

export async function passwordSignIn(
  deps: AuthDeps,
  input: { email: string; password: string; ip: string },
): Promise<PasswordSignInResult> {
  const email = normalizeEmail(input.email);
  if (email === null || input.password.length === 0 || input.password.length > 1024)
    return { ok: false, reason: "invalid_credentials" };
  if (!(await allowAttempt(deps, "login", email, input.ip)))
    return { ok: false, reason: "rate_limited" };
  const session = await deps.api.signInWithPassword(email, input.password);
  return session ? { ok: true, session } : { ok: false, reason: "invalid_credentials" };
}

export type MailRequestResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: "rate_limited" };

/** Sends a magic link or a reset link. Answers the same for unknown or malformed addresses. */
export async function requestEmailLink(
  deps: AuthDeps,
  kind: "magic" | "reset",
  input: { email: string; ip: string; redirectTo: string },
): Promise<MailRequestResult> {
  const email = normalizeEmail(input.email);
  if (email === null) return { ok: true };
  if (!(await allowAttempt(deps, kind, email, input.ip)))
    return { ok: false, reason: "rate_limited" };
  if (kind === "magic") await deps.api.sendMagicLink(email, input.redirectTo);
  else await deps.api.sendPasswordReset(email, input.redirectTo);
  return { ok: true };
}

const TOKEN_HASH_RE = /^[A-Za-z0-9_-]{16,256}$/;

/**
 * Opens an e-mail link. Supabase stores only a hash of the token, lets it work once and expires it
 * after the configured OTP lifetime (15 minutes, `docs/runbooks/auth-supabase.md`).
 */
export async function openEmailLink(
  deps: AuthDeps,
  input: { tokenHash: string | null; type: string | null },
): Promise<AuthSession | null> {
  const type: EmailLinkType | null =
    input.type === "recovery"
      ? "recovery"
      : input.type === "email" || input.type === "magiclink"
        ? "email"
        : null;
  if (type === null || input.tokenHash === null || !TOKEN_HASH_RE.test(input.tokenHash))
    return null;
  return deps.api.verifyEmailLink(input.tokenHash, type);
}

export type SetPasswordResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: PasswordProblem | "failed" };

export async function setNewPassword(
  deps: AuthDeps,
  tokens: SessionTokens,
  input: { password: string; email: string },
): Promise<SetPasswordResult> {
  const problem = checkPassword(input.password, input.email);
  if (problem !== null) return { ok: false, reason: problem };
  return (await deps.api.updatePassword(tokens, input.password))
    ? { ok: true }
    : { ok: false, reason: "failed" };
}

/** The verified user behind a session cookie and the level the session reached. */
export interface VerifiedSession {
  readonly user: AuthUser;
  readonly level: AuthLevel;
}

/**
 * Checks the session with the Auth server (revoked → `null` on this very request). An expired
 * access token is not refreshed here: the proxy does that before rendering.
 */
export async function verifySession(
  deps: Pick<AuthDeps, "api">,
  tokens: SessionTokens,
  level: AuthLevel,
  nowS: number,
): Promise<VerifiedSession | null> {
  if (tokens.expiresAt <= nowS) return null;
  const user = await deps.api.getUser(tokens.accessToken);
  return user ? { user, level } : null;
}

/** Signs out this session, or every session of the user ("Kijelentkezés minden eszközről"). */
export async function signOutSession(
  deps: Pick<AuthDeps, "api">,
  tokens: SessionTokens,
  everywhere: boolean,
): Promise<void> {
  await deps.api.signOut(tokens.accessToken, everywhere ? "global" : "local");
}
