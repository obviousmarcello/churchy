import { can, type Actor } from "@churchy/policy";
import { demoDirectory, demoIdentity } from "@/server/data-adapters";
import { demoModeEnabled } from "@/lib/demo/flag";
import { HOME_PATH, demoAccountByEmail, type AccountHome } from "@/lib/demo/accounts";
import { DEFAULT_PERSONA, selectContext, selectPersona } from "@/lib/demo/personas";
import { getDemoState, saveDemoSelection } from "@/server/demo";
import { actorFromIdentity, actorFromSession, getActor, getSessionStatus } from "@/server/session";
import { twoFactorRequiredRoles } from "@/server/auth/config";
import { resolveContext } from "@/server/auth/context";
import {
  clearSession,
  readContext,
  readSession,
  requestIp,
  requestOrigin,
  sessionAllowedHere,
  writeSession,
} from "@/server/auth/request";
import { authRuntime, loadSessionUser, recordSignIn } from "@/server/auth/runtime";
import { passwordSignIn, requestEmailLink, signOutSession } from "@/server/auth/service";

/**
 * Sign-in seam (SDD §10, Phase B): everything the login page and the *Kilépés* actions need from
 * an identity provider goes through {@link AuthProvider}. Today the only implementation is the mock
 * below (demo mode: the fictitious accounts of `lib/demo/accounts.ts`); Supabase Auth (magic link,
 * password, TOTP) replaces it by returning another provider from {@link getAuthProvider}. The
 * login page and the actions do not change.
 *
 * What a provider does NOT decide is what the signed-in person may do: that stays with `can()` and
 * the actor `server/session.ts` builds.
 */

export interface SignInInput {
  readonly email: string;
  readonly password: string;
  /** Slug of the church the person signed in from (`/belepes?egyhaz=…`), when known. */
  readonly churchSlug?: string | undefined;
}

export type SignInResult =
  /** Signed in; `destination` is the area to open first (an internal path). */
  | { readonly ok: true; readonly destination: string }
  /** Unknown address or wrong password (never says which). */
  | { readonly ok: false; readonly reason: "invalid_credentials" }
  /** Too many attempts for this account from here (5 per 15 minutes). */
  | { readonly ok: false; readonly reason: "rate_limited" }
  /** No identity provider is available on this deployment. */
  | { readonly ok: false; readonly reason: "unavailable" };

export type MagicLinkResult =
  /** A link was sent, or would have been: the answer is the same for unknown addresses. */
  { readonly ok: true } | { readonly ok: false; readonly reason: "unavailable" | "rate_limited" };

export interface AuthProvider {
  /** Whether this provider can sign people in at all on this deployment. */
  available(): boolean;
  signIn(input: SignInInput): Promise<SignInResult>;
  /** Mails a one-time sign-in link. Never reveals whether the address exists. */
  requestMagicLink(email: string): Promise<MagicLinkResult>;
  /** Mails a password-reset link. Never reveals whether the address exists. */
  requestPasswordReset(email: string): Promise<MagicLinkResult>;
  /** Ends the session (`everywhere`: every session of the account, on every device). */
  signOut(everywhere?: boolean): Promise<void>;
}

/** The area a person lands in after signing in: their account's home, if `can()` allows it. */
function destinationFor(actor: Actor, home: AccountHome): string {
  const tenant = actor.kind === "tenant" ? { tenantId: actor.tenantId } : null;
  const canAdmin = tenant !== null && can(actor, "news.create", tenant);
  const canWorkspace = tenant !== null && can(actor, "directory.open", tenant);
  const canDiocese = actor.kind === "org" && can(actor, "org.portal.open", { orgId: actor.orgId });
  const allowed: Record<AccountHome, boolean> = {
    admin: canAdmin,
    workspace: canWorkspace,
    diocese: canDiocese,
  };
  if (allowed[home]) return HOME_PATH[home];
  const fallback = (["workspace", "admin", "diocese"] as const).find((area) => allowed[area]);
  return fallback ? HOME_PATH[fallback] : "/";
}

/**
 * The mock provider (demo mode only): the fictitious demo accounts with any non-empty password.
 * Signing in sets the demo persona (and the church, when the person came from one), exactly like
 * the demo switcher does, so the app then sees a real actor built from the demo data.
 */
const mockAuthProvider: AuthProvider = {
  available: () => demoModeEnabled(),

  async signIn({ email, password, churchSlug }) {
    const demo = await getDemoState();
    if (demo === null) return { ok: false, reason: "unavailable" };
    const account = demoAccountByEmail(email);
    if (account === null || password.trim() === "")
      return { ok: false, reason: "invalid_credentials" };

    const directory = demoDirectory();
    let selection = demo.selection;
    const church = directory.contexts.find((c) => c.kind === "tenant" && c.slug === churchSlug);
    if (church) selection = selectContext(directory, selection, church.id);
    selection = selectPersona(directory, selection, account.persona);
    await saveDemoSelection(selection);

    const actor = actorFromIdentity(
      demoIdentity(demo.sessionId, selection.persona, selection.contextId),
    );
    return { ok: true, destination: destinationFor(actor, account.home) };
  },

  async requestMagicLink() {
    // Demo: no mail goes out (the outbox of the demo holds app notifications only).
    return demoModeEnabled() ? { ok: true } : { ok: false, reason: "unavailable" };
  },

  async requestPasswordReset() {
    // Demo: the demo accounts take any password, so there is nothing to reset.
    return demoModeEnabled() ? { ok: true } : { ok: false, reason: "unavailable" };
  },

  async signOut() {
    const demo = await getDemoState();
    if (demo === null) return;
    await saveDemoSelection(selectPersona(demo.directory, demo.selection, DEFAULT_PERSONA));
  },
};

/** Where e-mail links of this host land (`/belepes/link`, `/belepes/uj-jelszo`). */
async function linkTarget(path: string): Promise<string | null> {
  const origin = await requestOrigin();
  return origin === null ? null : `${origin}${path}`;
}

/**
 * Real sign-in with Supabase Auth (D-04, `AUTH_PROVIDER=supabase`). Sessions exist only on app
 * hosts (`sessionAllowedHere()`); on any other host the provider is unavailable.
 */
const supabaseAuthProvider: AuthProvider = {
  available: () => authRuntime() !== null,

  async signIn({ email, password }) {
    const runtime = authRuntime();
    if (runtime === null || !(await sessionAllowedHere()))
      return { ok: false, reason: "unavailable" };
    const result = await passwordSignIn(runtime.deps, { email, password, ip: await requestIp() });
    if (!result.ok) return result;
    await writeSession(result.session);
    await recordSignIn(result.session.userId);
    const user = await loadSessionUser(result.session.userId);
    if (user === null) return { ok: true, destination: "/" };
    const context = resolveContext(
      {
        tenantIds: user.memberships.map((m) => m.tenantId),
        orgIds: user.orgMemberships.map((m) => m.orgId),
      },
      null,
      await readContext(),
    );
    const { actor, block } = actorFromSession(
      { user, level: result.session.level, hasTwoFactor: false, totpFactorIds: [], context },
      twoFactorRequiredRoles(),
    );
    if (block === "choose_context") return { ok: true, destination: "/belepes/kornyezet" };
    if (block !== null) return { ok: true, destination: "/belepes/ketlepcsos" };
    const home: AccountHome = actor.kind === "org" ? "diocese" : "workspace";
    return { ok: true, destination: destinationFor(actor, home) };
  },

  async requestMagicLink(email) {
    const runtime = authRuntime();
    const redirectTo = await linkTarget("/belepes/link");
    if (runtime === null || redirectTo === null || !(await sessionAllowedHere()))
      return { ok: false, reason: "unavailable" };
    return requestEmailLink(runtime.deps, "magic", { email, ip: await requestIp(), redirectTo });
  },

  async requestPasswordReset(email) {
    const runtime = authRuntime();
    const redirectTo = await linkTarget("/belepes/link");
    if (runtime === null || redirectTo === null || !(await sessionAllowedHere()))
      return { ok: false, reason: "unavailable" };
    return requestEmailLink(runtime.deps, "reset", { email, ip: await requestIp(), redirectTo });
  },

  async signOut(everywhere = false) {
    const runtime = authRuntime();
    const tokens = await readSession();
    if (runtime !== null && tokens !== null) {
      // Revoked on the Auth server first: the cookie alone would not end the session.
      await signOutSession(runtime.deps, tokens, everywhere).catch(() => undefined);
    }
    await clearSession();
  },
};

/** The identity provider of this deployment: Supabase Auth when configured, else the demo mock. */
export function getAuthProvider(): AuthProvider {
  return authRuntime() !== null ? supabaseAuthProvider : mockAuthProvider;
}

/**
 * Where a signed-in person goes next (`/belepes/tovabb`): the 2FA step or the context choice when
 * their session is blocked, otherwise their area (as `can()` allows it); `/belepes` when nobody is
 * signed in.
 */
export async function signedInDestination(): Promise<string> {
  const status = await getSessionStatus();
  if (!status.signedIn) return "/belepes";
  if (status.block === "choose_context") return "/belepes/kornyezet";
  if (status.block !== null) return "/belepes/ketlepcsos";
  const actor = await getActor();
  if (actor.kind === "anonymous") return "/belepes/kornyezet";
  return destinationFor(actor, actor.kind === "org" ? "diocese" : "workspace");
}
