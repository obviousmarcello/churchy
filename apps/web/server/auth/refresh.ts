import {
  SEEN_RESOLUTION_S,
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
  | {
      readonly kind: "set";
      /** The cookie for the browser (activity renewed to now). */
      readonly value: string;
      /**
       * The cookie for this request's page, or `null` to keep the browser's: it carries the
       * PREVIOUS activity time, so the idle-timeout hook measures the gap before this request.
       */
      readonly forward: string | null;
    }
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
  if (!needsRefresh(tokens, input.nowS)) {
    // Renew the activity time at most once a minute; the page keeps the browser's cookie.
    const stale = tokens.seenAt === undefined || input.nowS - tokens.seenAt >= SEEN_RESOLUTION_S;
    return stale
      ? {
          kind: "set",
          value: encodeSessionCookie({ ...tokens, seenAt: input.nowS }),
          forward: null,
        }
      : { kind: "none" };
  }
  const next = await api.refresh(tokens.refreshToken).catch(() => null);
  if (next === null) return { kind: "clear" };
  return {
    kind: "set",
    value: encodeSessionCookie({ ...next, seenAt: input.nowS }),
    forward: encodeSessionCookie({ ...next, seenAt: tokens.seenAt }),
  };
}

export function sessionCookieWrite(action: SessionCookieAction, secure: boolean) {
  if (action.kind === "set")
    return { name: SESSION_COOKIE, value: action.value, options: sessionCookieOptions(secure) };
  if (action.kind === "clear")
    return { name: SESSION_COOKIE, value: "", options: clearedCookieOptions(secure) };
  return null;
}
