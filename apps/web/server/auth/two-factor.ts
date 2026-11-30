import { findRecoveryCode, generateRecoveryCodes, hashRecoveryCode } from "./recovery-codes";
import { allowAttempt, type AuthDeps } from "./service";
import type { SessionTokens } from "./cookies";
import type { AuthSession, TotpEnrollment } from "./supabase";

/**
 * Two-factor sign-in (D-04, SDD §13 / §28): TOTP through Supabase Auth MFA, recovery codes kept by
 * the app (Supabase has none). Storage is injected (`TwoFactorStore`, the platform database in
 * production), so the rules are tested without a database.
 */

export interface TwoFactorStore {
  replaceRecoveryCodes(userId: string, hashes: readonly string[]): Promise<void>;
  unusedRecoveryCodes(userId: string): Promise<{ id: string; hash: string }[]>;
  useRecoveryCode(userId: string, codeId: string): Promise<boolean>;
  deleteRecoveryCodes(userId: string): Promise<void>;
  setTwoFactorEnabled(userId: string, enabled: boolean): Promise<void>;
}

/** The issuer shown in authenticator apps. */
export const TOTP_ISSUER = "Churchy";

const CODE_RE = /^\d{6}$/;
const normalizeCode = (code: string) => code.replace(/\s/g, "");

export async function startEnrollment(
  deps: AuthDeps,
  tokens: SessionTokens,
): Promise<TotpEnrollment | null> {
  return deps.api.enrollTotp(tokens, TOTP_ISSUER);
}

export type ConfirmResult =
  | { readonly ok: true; readonly session: AuthSession; readonly recoveryCodes: readonly string[] }
  | { readonly ok: false; readonly reason: "wrong_code" | "rate_limited" };

/**
 * Confirms a new authenticator with its first code: the session becomes `aal2`, the profile
 * mirror is switched on, and fresh recovery codes are issued (shown once, stored hashed).
 */
export async function confirmEnrollment(
  deps: AuthDeps,
  store: TwoFactorStore,
  input: {
    tokens: SessionTokens;
    userId: string;
    email: string;
    factorId: string;
    code: string;
    ip: string;
  },
): Promise<ConfirmResult> {
  if (!(await allowAttempt(deps, "second_factor", input.email, input.ip)))
    return { ok: false, reason: "rate_limited" };
  const code = normalizeCode(input.code);
  if (!CODE_RE.test(code)) return { ok: false, reason: "wrong_code" };
  const session = await deps.api.verifyTotp(input.tokens, input.factorId, code);
  if (session === null || session.level !== "aal2") return { ok: false, reason: "wrong_code" };
  const recoveryCodes = generateRecoveryCodes();
  await store.replaceRecoveryCodes(
    input.userId,
    await Promise.all(recoveryCodes.map((c) => hashRecoveryCode(c))),
  );
  await store.setTwoFactorEnabled(input.userId, true);
  return { ok: true, session, recoveryCodes };
}

export type PromptResult =
  | { readonly ok: true; readonly session: AuthSession }
  | { readonly ok: false; readonly reason: "wrong_code" | "rate_limited" };

/** The 2FA step of a sign-in: a code from the authenticator raises the session to `aal2`. */
export async function verifySecondFactor(
  deps: AuthDeps,
  input: { tokens: SessionTokens; email: string; factorId: string; code: string; ip: string },
): Promise<PromptResult> {
  if (!(await allowAttempt(deps, "second_factor", input.email, input.ip)))
    return { ok: false, reason: "rate_limited" };
  const code = normalizeCode(input.code);
  if (!CODE_RE.test(code)) return { ok: false, reason: "wrong_code" };
  const session = await deps.api.verifyTotp(input.tokens, input.factorId, code);
  return session !== null && session.level === "aal2"
    ? { ok: true, session }
    : { ok: false, reason: "wrong_code" };
}

export type RecoveryResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "wrong_code" | "rate_limited" | "failed" };

/**
 * Lost authenticator: a valid, unused recovery code removes the account's TOTP factors (admin
 * call), so the person can enrol a new one; the used code is spent and the remaining ones are
 * deleted with the old authenticator. It does not by itself grant `aal2`: roles that require 2FA
 * stay blocked until the new authenticator is confirmed.
 */
export async function redeemRecoveryCode(
  deps: AuthDeps,
  store: TwoFactorStore,
  input: { userId: string; email: string; code: string; ip: string },
): Promise<RecoveryResult> {
  if (!(await allowAttempt(deps, "recovery_code", input.email, input.ip)))
    return { ok: false, reason: "rate_limited" };
  const stored = await store.unusedRecoveryCodes(input.userId);
  const index = await findRecoveryCode(
    input.code,
    stored.map((s) => s.hash),
  );
  if (index < 0) return { ok: false, reason: "wrong_code" };
  if (!(await store.useRecoveryCode(input.userId, stored[index]!.id)))
    return { ok: false, reason: "wrong_code" };
  if (!(await deps.api.removeTotpFactors(input.userId))) return { ok: false, reason: "failed" };
  await store.deleteRecoveryCodes(input.userId);
  await store.setTwoFactorEnabled(input.userId, false);
  return { ok: true };
}
