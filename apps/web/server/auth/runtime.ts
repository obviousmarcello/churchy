import "server-only";

import { realAuthEnabled } from "./config";
import type { AuthDeps } from "./service";
import { createSupabaseAuthApi, type SupabaseAuthApi } from "./supabase";
import type { TwoFactorStore } from "./two-factor";
import * as authDb from "@/server/platform-db/auth";
import { takeAuthAttempt } from "@/server/platform-db/auth";

/**
 * The live sign-in dependencies (D-04): Supabase Auth and the platform database. `null` when real
 * sign-in is off on this deployment (demo mode, or `AUTH_PROVIDER` not set). The only file of
 * `server/auth/` allowed to import `server/platform-db` (eslint.platform.mjs).
 */

let cached: { deps: AuthDeps; api: SupabaseAuthApi } | undefined;

export function authRuntime(): { deps: AuthDeps; api: SupabaseAuthApi } | null {
  if (!realAuthEnabled()) return null;
  if (cached === undefined) {
    const api = createSupabaseAuthApi({
      url: process.env.SUPABASE_URL!.trim(),
      publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY!.trim(),
      secretKey: process.env.SUPABASE_SECRET_KEY?.trim() || undefined,
    });
    const hashSecret =
      process.env.AUTH_HASH_SECRET?.trim() ||
      process.env.REQUEST_HASH_SALT?.trim() ||
      // Without a secret the keys are still hashes, just not keyed: never the plain values.
      "churchy-auth-rate-limit";
    cached = { api, deps: { api, takeAttempt: takeAuthAttempt, hashSecret } };
  }
  return cached;
}

/** The 2FA storage of the platform database (recovery codes, profile mirror). */
export const twoFactorStore: TwoFactorStore = {
  replaceRecoveryCodes: (u, h) => authDb.replaceRecoveryCodes(u, h),
  unusedRecoveryCodes: (u) => authDb.unusedRecoveryCodes(u),
  useRecoveryCode: (u, id) => authDb.useRecoveryCode(u, id),
  deleteRecoveryCodes: (u) => authDb.deleteRecoveryCodes(u),
  setTwoFactorEnabled: (u, e) => authDb.setTwoFactorEnabled(u, e),
};

export {
  contextNames,
  deleteRecoveryCodes,
  loadSessionUser,
  recordSignIn,
  replaceRecoveryCodes,
  setTwoFactorEnabled,
  unusedRecoveryCodes,
  useRecoveryCode,
} from "@/server/platform-db/auth";
export type {
  SessionMembership,
  SessionOrgMembership,
  SessionUser,
} from "@/server/platform-db/auth";
