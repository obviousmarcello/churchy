import "server-only";

import { cache } from "react";
import { resolveContext, type SessionContext } from "./context";
import { readContext, readSession } from "./request";
import { authRuntime, loadSessionUser, type SessionUser } from "./runtime";
import { verifySession } from "./service";
import { tokenLevel, type AuthLevel } from "./supabase";

/**
 * The signed-in person of this request (D-04), once per request (`cache`). `null`: no real
 * sign-in on this deployment, a public host, no or a revoked session, or an auth account without
 * a Churchy profile. Role logic stays in `server/session.ts` (the only file allowed to read role
 * lists); this only verifies the session and loads the memberships.
 */
export interface AuthenticatedRequest {
  readonly user: SessionUser;
  /** `aal2` when a second factor was verified in this session. */
  readonly level: AuthLevel;
  /** Whether the account has a verified authenticator app. */
  readonly hasTwoFactor: boolean;
  /** Its verified TOTP factors (the 2FA prompt verifies against the first). */
  readonly totpFactorIds: readonly string[];
  /** The church or diocese this request acts in; `null` until the person picks one. */
  readonly context: SessionContext | null;
}

export const getAuthenticatedRequest = cache(async (): Promise<AuthenticatedRequest | null> => {
  const runtime = authRuntime();
  if (runtime === null) return null;
  const tokens = await readSession();
  if (tokens === null) return null;
  const level = tokenLevel(tokens.accessToken);
  const verified = await verifySession(runtime.deps, tokens, level, Math.floor(Date.now() / 1000));
  if (verified === null) return null;
  const user = await loadSessionUser(verified.user.id);
  if (user === null) return null;
  const context = resolveContext(
    {
      tenantIds: user.memberships.map((m) => m.tenantId),
      orgIds: user.orgMemberships.map((m) => m.orgId),
    },
    // Host-based church/diocese resolution (D-03 host part) plugs in here.
    null,
    await readContext(),
  );
  return {
    user,
    level,
    hasTwoFactor: verified.user.totpFactorIds.length > 0,
    totpFactorIds: verified.user.totpFactorIds,
    context,
  };
});
