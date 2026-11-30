/**
 * The session cookies of real sign-in (D-04, SDD §4.1 / §13). Only ever set on app hosts
 * (`sessionHostAllowed()` in `./hosts.ts`); public church sites never receive a cookie.
 *
 * - `churchy_session`: the Supabase Auth tokens of the signed-in person (access + refresh token).
 *   The tokens are useless without the Auth server, which checks on every request that the session
 *   still exists, so "log out all devices" takes effect on the next request.
 * - `churchy_context`: which church or diocese the session acts in (`t:<uuid>` / `o:<uuid>`), never
 *   both (SDD §25.7). Not a permission: the membership is checked again on every request.
 *
 * Both are `HttpOnly; Secure; SameSite=Lax`, host-only (no `Domain` attribute, so a church's app
 * host cannot read another's) and live 30 days, renewed whenever the tokens are refreshed
 * (sliding expiry).
 */

export const SESSION_COOKIE = "churchy_session";
export const CONTEXT_COOKIE = "churchy_context";

/** 30 days: the sliding lifetime of a session without activity. */
export const SESSION_MAX_AGE_S = 30 * 24 * 60 * 60;

export interface SessionCookieOptions {
  readonly httpOnly: true;
  readonly secure: boolean;
  readonly sameSite: "lax";
  readonly path: "/";
  readonly maxAge: number;
}

/**
 * Cookie attributes for the session cookies. `secure` is off only for plain-http local
 * development (`http://localhost`); there is deliberately no `domain` (host-only).
 */
export function sessionCookieOptions(secure: boolean, maxAge = SESSION_MAX_AGE_S) {
  return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge } as const;
}

/** Options that delete a session cookie (same attributes, expired). */
export function clearedCookieOptions(secure: boolean) {
  return sessionCookieOptions(secure, 0);
}

export interface SessionTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  /** Unix seconds when the access token expires. */
  readonly expiresAt: number;
  /** Unix seconds of the last request seen with this session (idle timeout, D-04). */
  readonly seenAt?: number | undefined;
}

const TOKEN_RE = /^[A-Za-z0-9._-]{8,4096}$/;

/** Serializes the tokens for `churchy_session` (base64url JSON). */
export function encodeSessionCookie(tokens: SessionTokens): string {
  const json = JSON.stringify({
    a: tokens.accessToken,
    r: tokens.refreshToken,
    e: tokens.expiresAt,
    ...(tokens.seenAt === undefined ? {} : { s: tokens.seenAt }),
  });
  return Buffer.from(json, "utf8").toString("base64url");
}

/** The tokens in a `churchy_session` value, or `null` when it is missing or malformed. */
export function decodeSessionCookie(value: string | undefined | null): SessionTokens | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 12_000) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (typeof parsed !== "object" || parsed === null) return null;
    const { a, r, e, s } = parsed as Record<string, unknown>;
    if (typeof a !== "string" || typeof r !== "string" || typeof e !== "number") return null;
    if (!TOKEN_RE.test(a) || !TOKEN_RE.test(r) || !Number.isInteger(e) || e <= 0) return null;
    const seenAt = typeof s === "number" && Number.isInteger(s) && s > 0 ? s : undefined;
    return { accessToken: a, refreshToken: r, expiresAt: e, seenAt };
  } catch {
    return null;
  }
}

/** Refresh this long before the access token expires, so a request never carries a dead one. */
export const REFRESH_MARGIN_S = 120;

/** Whether the access token is expired or about to expire (`now` in unix seconds). */
export function needsRefresh(tokens: SessionTokens, now: number): boolean {
  return tokens.expiresAt - now <= REFRESH_MARGIN_S;
}

/** How often the proxy renews `seenAt` (so most requests send no cookie). */
export const SEEN_RESOLUTION_S = 60;

/**
 * Idle-timeout hook (D-04; used by the HR screens, SDD §28: 30 minutes): whether the session has
 * been idle longer than `maxIdleS`. A session without `seenAt` counts as idle.
 */
export function idleTooLong(tokens: SessionTokens, nowS: number, maxIdleS: number): boolean {
  return tokens.seenAt === undefined || nowS - tokens.seenAt > maxIdleS;
}
