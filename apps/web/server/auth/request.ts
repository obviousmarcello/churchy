import "server-only";

import { cookies, headers } from "next/headers";
import {
  CONTEXT_COOKIE,
  idleTooLong,
  SESSION_COOKIE,
  clearedCookieOptions,
  decodeSessionCookie,
  encodeSessionCookie,
  sessionCookieOptions,
  type SessionTokens,
} from "./cookies";
import { encodeContextCookie, parseContextCookie, type SessionContext } from "./context";
import { sessionHostAllowed } from "./hosts";
import { clientAddress } from "@/server/request-limiter";

/**
 * The request side of sign-in (Next.js `cookies()` / `headers()`): which host and origin the
 * request came to, and reading/writing the session cookies, always behind the host gate, so a
 * public host never gets or reads a session cookie.
 */

export async function requestHost(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-host") ?? h.get("host");
}

/** `https://<host>` of this request (`http` only for localhost), for e-mail link targets. */
export async function requestOrigin(): Promise<string | null> {
  const host = await requestHost();
  if (host === null) return null;
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `${local ? "http" : "https"}://${host}`;
}

export async function requestIp(): Promise<string> {
  return clientAddress(await headers());
}

const secureFor = (origin: string | null) => origin === null || origin.startsWith("https:");

/** Whether this request may carry a session at all (app host, not a public site). */
export async function sessionAllowedHere(): Promise<boolean> {
  return sessionHostAllowed(await requestHost());
}

export async function readSession(): Promise<SessionTokens | null> {
  if (!(await sessionAllowedHere())) return null;
  return decodeSessionCookie((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function writeSession(tokens: SessionTokens): Promise<boolean> {
  if (!(await sessionAllowedHere())) return false;
  const secure = secureFor(await requestOrigin());
  (await cookies()).set(SESSION_COOKIE, encodeSessionCookie(tokens), sessionCookieOptions(secure));
  return true;
}

export async function readContext(): Promise<SessionContext | null> {
  if (!(await sessionAllowedHere())) return null;
  return parseContextCookie((await cookies()).get(CONTEXT_COOKIE)?.value);
}

export async function writeContext(context: SessionContext): Promise<void> {
  if (!(await sessionAllowedHere())) return;
  const secure = secureFor(await requestOrigin());
  (await cookies()).set(CONTEXT_COOKIE, encodeContextCookie(context), sessionCookieOptions(secure));
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  const secure = secureFor(await requestOrigin());
  for (const name of [SESSION_COOKIE, CONTEXT_COOKIE]) {
    if (jar.has(name)) jar.set(name, "", clearedCookieOptions(secure));
  }
}

/** HR screens' idle timeout (SDD §28). */
export const HR_IDLE_TIMEOUT_S = 30 * 60;

/**
 * Idle-timeout hook (D-04): whether this request's session was idle longer than `maxIdleS` before
 * this request (the proxy hands the page the previous activity time). Screens that need it (HR,
 * D-71 ff.) sign the person out or ask them to sign in again when it is `true`.
 */
export async function sessionIdleTooLong(maxIdleS = HR_IDLE_TIMEOUT_S): Promise<boolean> {
  const tokens = await readSession();
  return tokens === null || idleTooLong(tokens, Math.floor(Date.now() / 1000), maxIdleS);
}
