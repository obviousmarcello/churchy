import type { CookieOptions } from "@supabase/ssr";
import { demoModeEnabled, type Env } from "@/lib/demo/flag";

/**
 * Configuration of Supabase Auth for the app (pure: no cookies, no network, importable anywhere).
 */

/** Whether Supabase Auth is configured and usable: real mode only, both variables set. */
export function supabaseAuthConfigured(env: Env = process.env): boolean {
  return (
    !demoModeEnabled(env) &&
    (env.SUPABASE_URL ?? "").trim() !== "" &&
    (env.SUPABASE_PUBLISHABLE_KEY ?? "").trim() !== ""
  );
}

/**
 * Attributes of the Supabase session cookies: httpOnly (the browser never reads the tokens), no
 * `Domain` (host-only: the cookie goes to the app host and never to a church's public host),
 * `SameSite=Lax`, `Secure` on every deployed environment (`APP_ENV` staging, uat or production),
 * 30 days like the session of SDD §13. Shared by the server client and the proxy.
 */
export function sessionCookieOptions(env: Env = process.env): CookieOptions {
  const appEnv = (env.APP_ENV ?? "").trim().toLowerCase();
  return {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: appEnv === "staging" || appEnv === "production" || appEnv === "uat",
    maxAge: 60 * 60 * 24 * 30,
  };
}
