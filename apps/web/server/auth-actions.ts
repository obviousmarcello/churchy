"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { looksLikeEmail } from "@/lib/demo/accounts";
import { getAuthProvider } from "@/server/auth";
import type { PasswordProblem } from "@/server/auth/passwords";
import { parseContextCookie } from "@/server/auth/context";
import { getAuthenticatedRequest } from "@/server/auth/resolve";
import {
  clearSession,
  readSession,
  requestIp,
  writeContext,
  writeSession,
} from "@/server/auth/request";
import { authRuntime } from "@/server/auth/runtime";
import { allowAttempt, openEmailLink, setNewPassword } from "@/server/auth/service";
import { twoFactorStore } from "@/server/auth/runtime";
import {
  confirmEnrollment,
  redeemRecoveryCode,
  startEnrollment,
  verifySecondFactor,
} from "@/server/auth/two-factor";
import { authAction } from "@/server/policy";

/**
 * Sign-in actions (D-04): the login form, e-mail links, new password, sign-out and the
 * church ↔ diocese switch. `authAction()` exemptions of the policy wrapper: they act only on the
 * person's own Auth account and session cookies (rate-limited, generic answers), never on tenant
 * data, including the two-factor steps.
 */

/** What the login form shows after a submit (`/belepes`). */
export interface SignInState {
  readonly status: "idle" | "error" | "link-sent" | "reset-sent" | "unavailable";
  /** Which message of `public.login.errors` to show, for `status: "error"`. */
  readonly error?:
    "emailRequired" | "emailInvalid" | "passwordRequired" | "invalid" | "rateLimited" | "generic";
  /** The address as typed, so the form keeps it. */
  readonly email: string;
}

const ChurchSlug = z.string().regex(/^[a-z0-9-]{1,80}$/);

/**
 * The login form (`/belepes`): password sign-in, magic link or password reset, by the submit
 * button's `intent`. The identity provider is behind `getAuthProvider()` (Supabase Auth, or the
 * demo's mock); a successful sign-in redirects to the person's area.
 */
export const signIn = authAction(
  async (_previous: SignInState, formData: FormData): Promise<SignInState> => {
    const provider = getAuthProvider();
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const intent = String(formData.get("intent") ?? "password");
    if (!provider.available()) return { status: "unavailable", email };

    if (email === "") return { status: "error", error: "emailRequired", email };
    if (!looksLikeEmail(email)) return { status: "error", error: "emailInvalid", email };

    if (intent === "link" || intent === "forgot") {
      const result =
        intent === "link"
          ? await provider.requestMagicLink(email)
          : await provider.requestPasswordReset(email);
      if (result.ok) return { status: intent === "link" ? "link-sent" : "reset-sent", email };
      return result.reason === "rate_limited"
        ? { status: "error", error: "rateLimited", email }
        : { status: "unavailable", email };
    }

    if (password === "") return { status: "error", error: "passwordRequired", email };
    const church = ChurchSlug.safeParse(formData.get("church"));
    const result = await provider.signIn({
      email,
      password,
      churchSlug: church.success ? church.data : undefined,
    });
    if (!result.ok) {
      if (result.reason === "unavailable") return { status: "unavailable", email };
      return {
        status: "error",
        error: result.reason === "rate_limited" ? "rateLimited" : "invalid",
        email,
      };
    }
    revalidatePath("/", "layout");
    redirect(result.destination);
  },
);

/** *Kilépés*: ends this session; a visitor again, back on the landing page. */
export const signOut = authAction(async (): Promise<void> => {
  await getAuthProvider().signOut(false);
  revalidatePath("/", "layout");
  redirect("/");
});

/** *Kijelentkezés minden eszközről*: revokes every session of the account (all devices). */
export const signOutEverywhere = authAction(async (): Promise<void> => {
  await getAuthProvider().signOut(true);
  revalidatePath("/", "layout");
  redirect("/belepes?kijelentkezve=mindenhol");
});

/** What the e-mail link page shows after the *Belépés* button. */
export interface LinkState {
  readonly status: "idle" | "invalid" | "unavailable";
}

/**
 * The *Belépés* button of `/belepes/link`: redeems the e-mail link's one-time token. A POST, not
 * the GET of the link itself, so mail scanners that open links cannot use up the token. A reset
 * link continues to *Új jelszó*; a magic link signs in.
 */
export const openLink = authAction(
  async (_previous: LinkState, formData: FormData): Promise<LinkState> => {
    const runtime = authRuntime();
    if (runtime === null) return { status: "unavailable" };
    const type = String(formData.get("type") ?? "");
    const session = await openEmailLink(runtime.deps, {
      tokenHash: String(formData.get("token_hash") ?? "") || null,
      type,
    });
    if (session === null) return { status: "invalid" };
    if (!(await writeSession(session))) return { status: "unavailable" };
    revalidatePath("/", "layout");
    redirect(type === "recovery" ? "/belepes/uj-jelszo" : "/belepes/tovabb");
  },
);

/** What the new-password form shows (`/belepes/uj-jelszo`). */
export interface NewPasswordState {
  readonly status: "idle" | "error" | "expired";
  readonly error?: PasswordProblem | "mismatch" | "failed" | "rateLimited";
}

/** *Új jelszó*: sets the password of the signed-in account (after a reset link). */
export const chooseNewPassword = authAction(
  async (_previous: NewPasswordState, formData: FormData): Promise<NewPasswordState> => {
    const runtime = authRuntime();
    const tokens = await readSession();
    const auth = await getAuthenticatedRequest();
    if (runtime === null || tokens === null || auth === null) return { status: "expired" };
    const password = String(formData.get("password") ?? "");
    if (password !== String(formData.get("confirm") ?? ""))
      return { status: "error", error: "mismatch" };
    if (!(await allowAttempt(runtime.deps, "reset", auth.user.email, await requestIp())))
      return { status: "error", error: "rateLimited" };
    const result = await setNewPassword(runtime.deps, tokens, { password, email: auth.user.email });
    if (!result.ok) return { status: "error", error: result.reason };
    // Other devices may have been signed in by whoever knew the old password.
    await runtime.api.signOut(tokens.accessToken, "others").catch(() => undefined);
    revalidatePath("/", "layout");
    redirect("/belepes/tovabb");
  },
);

/**
 * *Egyházmegye ↔ Plébánia*: switches the session's context. Only a context the person holds a
 * membership in is stored, and it grants nothing by itself: the actor is rebuilt from that
 * membership on the next request.
 */
export const chooseContext = authAction(async (formData: FormData): Promise<void> => {
  const auth = await getAuthenticatedRequest();
  const context = parseContextCookie(String(formData.get("context") ?? ""));
  if (auth === null) {
    await clearSession();
    redirect("/belepes");
  }
  const holds =
    context !== null &&
    (context.kind === "tenant"
      ? auth.user.memberships.some((m) => m.tenantId === context.tenantId)
      : auth.user.orgMemberships.some((m) => m.orgId === context.orgId));
  if (holds) await writeContext(context);
  revalidatePath("/", "layout");
  redirect("/belepes/tovabb");
});

/** The 2FA screens' state (`/belepes/ketlepcsos`). */
export interface TwoFactorState {
  readonly status: "idle" | "enrolling" | "codes" | "error" | "expired" | "recovered";
  /** While enrolling: the new authenticator (QR code, manual key). */
  readonly enrollment?: {
    readonly factorId: string;
    readonly qrSvg: string;
    readonly secret: string;
  };
  /** After confirming: the recovery codes, shown once. */
  readonly recoveryCodes?: readonly string[];
  readonly error?: "wrong_code" | "rate_limited" | "failed";
}

async function signedIn() {
  const runtime = authRuntime();
  const tokens = await readSession();
  const auth = await getAuthenticatedRequest();
  return runtime && tokens && auth ? { runtime, tokens, auth } : null;
}

/** *Kétlépcsős belépés bekapcsolása*: starts a new authenticator (QR code + manual key). */
export const startTwoFactor = authAction(async (): Promise<TwoFactorState> => {
  const s = await signedIn();
  if (s === null) return { status: "expired" };
  const enrollment = await startEnrollment(s.runtime.deps, s.tokens);
  return enrollment === null
    ? { status: "error", error: "failed" }
    : {
        status: "enrolling",
        enrollment: {
          factorId: enrollment.factorId,
          qrSvg: enrollment.qrSvg,
          secret: enrollment.secret,
        },
      };
});

/** Confirms the new authenticator with its first code; shows the recovery codes once. */
export const confirmTwoFactor = authAction(
  async (previous: TwoFactorState, formData: FormData): Promise<TwoFactorState> => {
    const s = await signedIn();
    if (s === null || !previous.enrollment) return { status: "expired" };
    const result = await confirmEnrollment(s.runtime.deps, twoFactorStore, {
      tokens: s.tokens,
      userId: s.auth.user.userId,
      email: s.auth.user.email,
      factorId: previous.enrollment.factorId,
      code: String(formData.get("code") ?? ""),
      ip: await requestIp(),
    });
    if (!result.ok) return { ...previous, status: "enrolling", error: result.reason };
    await writeSession(result.session);
    return { status: "codes", recoveryCodes: result.recoveryCodes };
  },
);

/** The 2FA step of a sign-in: a code from the authenticator app. */
export const verifyTwoFactor = authAction(
  async (_previous: TwoFactorState, formData: FormData): Promise<TwoFactorState> => {
    const s = await signedIn();
    const factorId = s?.auth.totpFactorIds[0];
    if (s === null || factorId === undefined) return { status: "expired" };
    const result = await verifySecondFactor(s.runtime.deps, {
      tokens: s.tokens,
      email: s.auth.user.email,
      factorId,
      code: String(formData.get("code") ?? ""),
      ip: await requestIp(),
    });
    if (!result.ok) return { status: "error", error: result.reason };
    await writeSession(result.session);
    revalidatePath("/", "layout");
    redirect("/belepes/tovabb");
  },
);

/** *Elvesztettem a telefonomat*: a recovery code removes the lost authenticator. */
export const recoverTwoFactor = authAction(
  async (_previous: TwoFactorState, formData: FormData): Promise<TwoFactorState> => {
    const s = await signedIn();
    if (s === null) return { status: "expired" };
    const result = await redeemRecoveryCode(s.runtime.deps, twoFactorStore, {
      userId: s.auth.user.userId,
      email: s.auth.user.email,
      code: String(formData.get("code") ?? ""),
      ip: await requestIp(),
    });
    if (!result.ok) return { status: "error", error: result.reason };
    // The old authenticator is gone: sign out the other devices that may hold it.
    await s.runtime.api.signOut(s.tokens.accessToken, "others").catch(() => undefined);
    revalidatePath("/", "layout");
    return { status: "recovered" };
  },
);
