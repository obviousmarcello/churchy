import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import type { Env } from "@/lib/demo/flag";
import { sessionCookieOptions, supabaseAuthConfigured } from "@/server/supabase-config";

/**
 * Supabase Auth session for the App Router (SDD §10, §13). One module is the whole boundary to
 * Supabase Auth: the provider (`server/auth.ts`), the actor resolver (`server/session.ts`), the
 * proxy refresh and the MFA pages use these functions, and tests mock this module.
 *
 * The session lives in httpOnly cookies of the app host only: no `Domain` attribute (so never sent
 * to a church's public host), `Secure` on staging/production, `SameSite=Lax`. `@supabase/ssr`
 * stores the tokens (chunked) in them; the browser never reads them. Public church hosts never see
 * or set one of these cookies.
 */

/** The authenticator assurance level of a session: `aal2` after a TOTP challenge. */
export type AuthLevel = "aal1" | "aal2";

export interface SupabaseSession {
  readonly userId: string;
  readonly email: string | null;
  readonly level: AuthLevel;
}

/**
 * The origin of this app host (`https://app.example`), for the magic link's callback. Supabase only
 * redirects to addresses on its own allow-list, so a forged `Host` header cannot redirect anywhere.
 */
export async function appOrigin(env: Env = process.env): Promise<string> {
  const configured = (env.APP_URL ?? "").trim().replace(/\/+$/, "");
  if (configured !== "") return configured;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * A Supabase client bound to this request's cookies. In a Server Component the cookie store is
 * read-only: the `setAll` write is then ignored on purpose (the proxy refreshes the session).
 */
export async function createSupabaseServerClient(env: Env = process.env): Promise<SupabaseClient> {
  const store = await cookies();
  return createServerClient(env.SUPABASE_URL as string, env.SUPABASE_PUBLISHABLE_KEY as string, {
    cookieOptions: sessionCookieOptions(env),
    auth: { flowType: "pkce", autoRefreshToken: false, detectSessionInUrl: false },
    cookies: {
      getAll: () => store.getAll(),
      setAll(items) {
        try {
          for (const { name, value, options } of items) store.set(name, value, options);
        } catch {
          // Server Component: cookies are read-only here.
        }
      },
    },
  });
}

/**
 * The verified session of this request, or `null` (no cookie, expired, forged, or Supabase not
 * configured). `getClaims()` verifies the token's signature; it never trusts the cookie as is.
 */
export async function getSupabaseSession(env: Env = process.env): Promise<SupabaseSession | null> {
  if (!supabaseAuthConfigured(env)) return null;
  try {
    const client = await createSupabaseServerClient(env);
    const { data, error } = await client.auth.getClaims();
    const claims = data?.claims;
    if (error || !claims || typeof claims.sub !== "string") return null;
    return {
      userId: claims.sub,
      email: typeof claims.email === "string" ? claims.email : null,
      level: claims.aal === "aal2" ? "aal2" : "aal1",
    };
  } catch {
    return null;
  }
}
