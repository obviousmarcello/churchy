import { can, type Actor } from "@churchy/policy";
import { demoDirectory, demoIdentity } from "@/server/data-adapters";
import { demoModeEnabled, type Env } from "@/lib/demo/flag";
import { HOME_PATH, demoAccountByEmail, type AccountHome } from "@/lib/demo/accounts";
import { DEFAULT_PERSONA, selectContext, selectPersona } from "@/lib/demo/personas";
import { getDemoState, saveDemoSelection } from "@/server/demo";
import { accountForSupabaseUser, actorFromIdentity } from "@/server/session";
import { supabaseAuthConfigured } from "@/server/supabase-config";
import type { createSupabaseServerClient } from "@/server/supabase-auth";

// The Supabase session code is server-only: loaded when a real sign-in needs it.
const supabaseAuth = () => import("@/server/supabase-auth");

/**
 * Sign-in seam (SDD §10, Phase B): everything the login page and the *Kilépés* actions need from
 * an identity provider goes through {@link AuthProvider}: the mock below (demo mode: the
 * fictitious accounts of `lib/demo/accounts.ts`) or Supabase Auth (password and magic link, with
 * TOTP, SDD §13) outside demo mode when `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are set.
 * {@link getAuthProvider} picks one; the login page and the actions do not change.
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
  /** No identity provider is available on this deployment. */
  | { readonly ok: false; readonly reason: "unavailable" };

export type MagicLinkResult =
  /** A link was sent, or would have been: the answer is the same for unknown addresses. */
  { readonly ok: true } | { readonly ok: false; readonly reason: "unavailable" };

export interface AuthProvider {
  /** Whether this provider can sign people in at all on this deployment. */
  available(): boolean;
  signIn(input: SignInInput): Promise<SignInResult>;
  /** Mails a one-time sign-in link. Never reveals whether the address exists. */
  requestMagicLink(email: string): Promise<MagicLinkResult>;
  /**
   * Finishes a magic-link sign-in: exchanges the one-time `code` of the callback URL for a session.
   * `null` when the code is invalid, expired or already used.
   */
  completeMagicLink(code: string): Promise<{ readonly destination: string } | null>;
  /** Ends the session: the person is a visitor again. */
  signOut(): Promise<void>;
}

/** The page of the second step: TOTP enrolment (first time) or challenge. */
export const MFA_PATH = "/belepes/ketlepcsos";
/** Where a platform operator lands (the platform console). */
export const OPERATOR_HOME = "/platform/egyhazak";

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

  async completeMagicLink() {
    return null;
  },

  async signOut() {
    const demo = await getDemoState();
    if (demo === null) return;
    await saveDemoSelection(selectPersona(demo.directory, demo.selection, DEFAULT_PERSONA));
  },
};

/**
 * Where a person goes right after the password or link was accepted: the second step when TOTP is
 * mandatory for them (or they enrolled one), else their area. `null` when they have no account
 * here (a Supabase user without membership or operator row), who must not stay signed in.
 */
export async function destinationAfterSignIn(
  client: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
): Promise<string | null> {
  const account = await accountForSupabaseUser(userId);
  if (account === null) return null;
  const { data } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  const current = data?.currentLevel ?? "aal1";
  const next = data?.nextLevel ?? "aal1";
  if (current !== "aal2" && (account.mfaRequired || next === "aal2")) return MFA_PATH;
  if (account.actor.kind === "platform") return OPERATOR_HOME;
  return destinationFor(account.actor, "workspace");
}

/**
 * The Supabase Auth provider (real mode). Accounts are created by invitation only: nothing here
 * signs anyone up (`shouldCreateUser: false`), and no answer says whether an address exists.
 */
const supabaseAuthProvider: AuthProvider = {
  // Only returned by `getAuthProvider()` when Supabase Auth is configured.
  available: () => true,

  async signIn({ email, password }) {
    try {
      const { createSupabaseServerClient } = await supabaseAuth();
      const client = await createSupabaseServerClient();
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error || !data.user) return { ok: false, reason: "invalid_credentials" };
      const destination = await destinationAfterSignIn(client, data.user.id);
      if (destination === null) {
        await client.auth.signOut();
        return { ok: false, reason: "invalid_credentials" };
      }
      return { ok: true, destination };
    } catch {
      return { ok: false, reason: "unavailable" };
    }
  },

  async requestMagicLink(email) {
    try {
      const { createSupabaseServerClient, appOrigin } = await supabaseAuth();
      const client = await createSupabaseServerClient();
      // The error of an unknown address is dropped on purpose: the answer is always the same.
      await client.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: `${await appOrigin()}/belepes/megerosites`,
        },
      });
      return { ok: true };
    } catch {
      return { ok: false, reason: "unavailable" };
    }
  },

  async completeMagicLink(code) {
    try {
      const { createSupabaseServerClient } = await supabaseAuth();
      const client = await createSupabaseServerClient();
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (error || !data.user) return null;
      const destination = await destinationAfterSignIn(client, data.user.id);
      if (destination === null) {
        await client.auth.signOut();
        return null;
      }
      return { destination };
    } catch {
      return null;
    }
  },

  async signOut() {
    try {
      const { createSupabaseServerClient } = await supabaseAuth();
      const client = await createSupabaseServerClient();
      await client.auth.signOut();
    } catch {
      // Nothing to end.
    }
  },
};

/**
 * The identity provider of this deployment: the mock in demo mode, Supabase Auth when it is
 * configured, otherwise the mock, which then reports itself unavailable (SDD §10).
 */
export function getAuthProvider(env: Env = process.env): AuthProvider {
  if (!demoModeEnabled(env) && supabaseAuthConfigured(env)) return supabaseAuthProvider;
  return mockAuthProvider;
}
