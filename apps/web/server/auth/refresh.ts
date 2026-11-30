import {
  SESSION_COOKIE,
  clearedCookieOptions,
  decodeSessionCookie,
  encodeSessionCookie,
  needsRefresh,
  sessionCookieOptions,
} from "./cookies";
import { sessionHostAllowed, type SessionHostEnv } from "./hosts";
import type { SupabaseAuthApi } from "./supabase";

/** What the proxy does with the session cookie of a request. */
export type SessionCookieAction =
  | { readonly kind: "none" }
  /** New tokens: forward them to the page and send them to the browser (sliding 30 days). */
  | { readonly kind: "set"; readonly value: string }
  /** The session is gone (refresh refused): drop the cookie. */
  | { readonly kind: "clear" };

/**
 * Before rendering (proxy): refreshes the Supabase tokens of a session cookie that is about to
 * expire, so pages never see a dead access token. Only on hosts that may carry a session; a
 * cookie on any other host is ignored (and never renewed).
 */
export async function refreshSessionCookie(
  input: { host: string | null; cookie: string | undefined; nowS: number },
  api: Pick<SupabaseAuthApi, "refresh">,
  env?: SessionHostEnv,
): Promise<SessionCookieAction> {
  if (input.cookie === undefined || !sessionHostAllowed(input.host, env)) return { kind: "none" };
  const tokens = decodeSessionCookie(input.cookie);
  if (tokens === null) return { kind: "clear" };
  if (!needsRefresh(tokens, input.nowS)) return { kind: "none" };
  const next = await api.refresh(tokens.refreshToken).catch(() => null);
  return next === null ? { kind: "clear" } : { kind: "set", value: encodeSessionCookie(next) };
}

export function sessionCookieWrite(action: SessionCookieAction, secure: boolean) {
  if (action.kind === "set")
    return { name: SESSION_COOKIE, value: action.value, options: sessionCookieOptions(secure) };
  if (action.kind === "clear")
    return { name: SESSION_COOKIE, value: "", options: clearedCookieOptions(secure) };
  return null;
}
