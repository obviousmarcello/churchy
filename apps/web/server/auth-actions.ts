"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { looksLikeEmail } from "@/lib/demo/accounts";
import { getAuthProvider } from "@/server/auth";
import { authAction } from "@/server/policy";

/**
 * Sign-in and sign-out actions (SDD §10, §13): the login form of `/belepes` and *Kilépés*. Both
 * work with the identity provider of the deployment (`server/auth.ts`), in demo mode and outside.
 */

/** What the login form shows after a submit (`/belepes`). */
export interface SignInState {
  readonly status: "idle" | "error" | "link-sent" | "forgot" | "unavailable";
  /** Which message of `public.login.errors` to show, for `status: "error"`. */
  readonly error?: "emailRequired" | "emailInvalid" | "passwordRequired" | "invalid" | "generic";
  /** The address as typed, so the form keeps it. */
  readonly email: string;
}

const ChurchSlug = z.string().regex(/^[a-z0-9-]{1,80}$/);

/**
 * The login form (`/belepes`): password sign-in, magic link or the forgotten-password stub, by
 * the submit button's `intent`. The identity provider is behind `getAuthProvider()` (the mock in demo mode,
 * Supabase Auth otherwise); a successful sign-in redirects to the person's area. It is an
 * `authAction()`: the person is not signed in yet, so there is no actor to check, and no tenant
 * data is touched. Without an identity provider the form says so instead of failing.
 */
export const signIn = authAction(
  async (_previous: SignInState, formData: FormData): Promise<SignInState> => {
    const provider = getAuthProvider();
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const intent = String(formData.get("intent") ?? "password");
    if (!provider.available()) return { status: "unavailable", email };
    if (intent === "forgot") return { status: "forgot", email };

    if (email === "") return { status: "error", error: "emailRequired", email };
    if (!looksLikeEmail(email)) return { status: "error", error: "emailInvalid", email };

    if (intent === "link") {
      const result = await provider.requestMagicLink(email);
      return result.ok ? { status: "link-sent", email } : { status: "unavailable", email };
    }

    if (password === "") return { status: "error", error: "passwordRequired", email };
    const church = ChurchSlug.safeParse(formData.get("church"));
    const result = await provider.signIn({
      email,
      password,
      churchSlug: church.success ? church.data : undefined,
    });
    if (!result.ok) {
      return result.reason === "unavailable"
        ? { status: "unavailable", email }
        : { status: "error", error: "invalid", email };
    }
    revalidatePath("/", "layout");
    redirect(result.destination);
  },
);

/** *Kilépés* in the admin and workspace frames: a visitor again, back on the landing page. */
export const signOut = authAction(async (): Promise<void> => {
  await getAuthProvider().signOut();
  revalidatePath("/", "layout");
  redirect("/");
});
