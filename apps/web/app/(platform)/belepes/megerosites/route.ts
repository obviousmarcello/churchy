import { NextResponse } from "next/server";
import { getAuthProvider } from "@/server/auth";
import { appOrigin } from "@/server/supabase-auth";

// Reads the one-time code of the link and sets the session cookies.
export const dynamic = "force-dynamic";

/**
 * Callback of the magic link (`/belepes/megerosites?code=…`, SDD §10): exchanges the one-time code
 * for a session (cookies on the app host only) and sends the person to their area, or to the
 * second step where TOTP is mandatory. A bad, expired or reused code goes back to the sign-in with
 * a notice; the answer never says why. It only reads the code, so it is a plain GET handler.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const origin = await appOrigin();
  const code = new URL(request.url).searchParams.get("code") ?? "";
  const provider = getAuthProvider();
  const result =
    provider.available() && /^[\w-]{8,512}$/.test(code)
      ? await provider.completeMagicLink(code)
      : null;
  const target = result ? result.destination : "/belepes?hiba=link";
  const response = NextResponse.redirect(new URL(target, origin), 303);
  response.headers.set("cache-control", "no-store");
  return response;
}
