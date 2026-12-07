"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { destinationAfterSignIn } from "@/server/auth";
import { authAction } from "@/server/policy";
import { createSupabaseServerClient, getSupabaseSession } from "@/server/supabase-auth";

/**
 * The second step of sign-in (SDD §13): TOTP enrolment and challenge with Supabase Auth MFA. Both
 * act on the caller's own, already password- or link-verified session (`aal1`), so there is no
 * actor yet for `can()`: they are `authAction()`s (lint allows them only here).
 */

export interface MfaState {
  readonly status: "idle" | "enrolling" | "error";
  /** Which message of `public.login.mfa.errors` to show, for `status: "error"`. */
  readonly error?: "codeRequired" | "invalid" | "generic";
  /** The factor being enrolled or challenged. */
  readonly factorId?: string;
  /** SVG data URI of the enrolment QR code (only while enrolling). */
  readonly qr?: string;
  /** The same key as text, for authenticator apps that cannot scan (only while enrolling). */
  readonly secret?: string;
}

const CODE = /^\d{6}$/;
const FACTOR_ID = /^[0-9a-f-]{36}$/i;

/**
 * Form action of `/belepes/ketlepcsos`, by the submit button's `intent`: `start` begins a TOTP
 * enrolment (any unfinished earlier attempt is discarded first), `verify` checks the 6-digit code
 * against the factor (enrolment or challenge) and, if right, upgrades the session to `aal2`.
 */
export const mfaStep = authAction(
  async (previous: MfaState, formData: FormData): Promise<MfaState> => {
    if ((await getSupabaseSession()) === null) redirect("/belepes");
    const client = await createSupabaseServerClient();
    const intent = String(formData.get("intent") ?? "verify");

    if (intent === "start") {
      const listed = await client.auth.mfa.listFactors();
      if (listed.error) return { status: "error", error: "generic" };
      // A person who already has a TOTP factor passes the challenge; a password-only session must
      // never be able to add a second factor of its own.
      if (listed.data.totp.length > 0) return { status: "error", error: "generic" };
      // Unfinished earlier attempts are dropped.
      for (const factor of listed.data.all) {
        if (factor.status === "unverified") await client.auth.mfa.unenroll({ factorId: factor.id });
      }
      const enrolled = await client.auth.mfa.enroll({ factorType: "totp", issuer: "Churchy" });
      if (enrolled.error || !enrolled.data) return { status: "error", error: "generic" };
      return {
        status: "enrolling",
        factorId: enrolled.data.id,
        qr: enrolled.data.totp.qr_code,
        secret: enrolled.data.totp.secret,
      };
    }

    const factorId = String(formData.get("factorId") ?? "");
    const code = String(formData.get("code") ?? "").replace(/\s+/g, "");
    // A wrong code keeps the enrolment on screen (QR code and key), a challenge just shows the error.
    const again = (error: NonNullable<MfaState["error"]>): MfaState => ({
      ...previous,
      status: previous.status === "enrolling" ? "enrolling" : "error",
      error,
    });
    if (!FACTOR_ID.test(factorId)) return { status: "error", error: "generic" };
    if (code === "") return again("codeRequired");
    if (!CODE.test(code)) return again("invalid");

    const verified = await client.auth.mfa.challengeAndVerify({ factorId, code });
    if (verified.error) return again("invalid");

    const destination = await destinationAfterSignIn(client, verified.data.user.id);
    revalidatePath("/", "layout");
    redirect(destination ?? "/belepes");
  },
);
