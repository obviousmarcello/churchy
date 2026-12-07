import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { demoModeEnabled, type Env } from "@/lib/demo/flag";
import { sessionCookieOptions } from "@/server/supabase-config";

/**
 * Keeps the Supabase session fresh from the proxy (SDD §13). Server Components cannot write
 * cookies, so an expired access token is renewed here, on the way in, and the new cookies are put
 * on both the forwarded request and the response.
 *
 * Only requests that already carry a Supabase auth cookie are touched: a church's public host never
 * has one (the cookies are host-only on the app host), so those requests stay cookie-free.
 */

export interface CookieToSet {
  readonly name: string;
  readonly value: string;
  readonly options: CookieOptions;
}

interface CookieSource {
  getAll(): { name: string; value: string }[];
}

const AUTH_COOKIE = /^sb-.+-auth-token/;

/** The cookies to set after renewing the session; empty when there is nothing to renew. */
export async function refreshSupabaseSession(
  cookies: CookieSource,
  env: Env = process.env,
): Promise<CookieToSet[]> {
  const url = (env.SUPABASE_URL ?? "").trim();
  const key = (env.SUPABASE_PUBLISHABLE_KEY ?? "").trim();
  if (demoModeEnabled(env) || url === "" || key === "") return [];
  if (!cookies.getAll().some((c) => AUTH_COOKIE.test(c.name))) return [];

  const changed: CookieToSet[] = [];
  try {
    const client = createServerClient(url, key, {
      cookieOptions: sessionCookieOptions(env),
      auth: { flowType: "pkce", autoRefreshToken: false, detectSessionInUrl: false },
      cookies: {
        getAll: () => cookies.getAll(),
        setAll: (items) => {
          changed.push(...items);
        },
      },
    });
    await client.auth.getClaims(); // renews an expired access token and reports the new cookies
  } catch {
    // A failing refresh leaves the old cookies; the page then sees an anonymous visitor.
  }
  return changed;
}
