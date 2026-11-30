import type { Actor } from "@churchy/policy";
import { can, orgActor, tenantActor } from "@churchy/policy";
import type { Membership } from "@churchy/contracts";
import { contextOf } from "@/lib/demo/personas";
import { demoDirectory, demoIdentity, type DemoIdentity } from "@/server/data-adapters";
import { getDraftSite } from "@/server/draft-site";
import { DRAFT_TENANT_ID } from "@/server/site-builder/draft-site";
import { getDemoState, type DemoState } from "@/server/demo";
import { realAuthEnabled, twoFactorRequiredRoles } from "@/server/auth/config";
import type { AuthenticatedRequest } from "@/server/auth/resolve";

/**
 * Session / actor access — THE single seam through which the app learns who is acting.
 *
 * Everything that needs permissions (RSC pages, nav, server helpers) calls `getActor()`; nothing
 * else may read roles or build actors (the lint rule in `eslint.permissions.mjs` exempts only
 * this file).
 *
 * - Demo mode (D-92, `DEMO_MODE=1`): the role switcher replaces login. The selected persona is
 *   looked up in the visitor's demo data (membership, teams, managed rooms, HR scopes, direct
 *   reports, diocesan links) and turned into a real `Actor` by `actorFromIdentity()`, so menus,
 *   buttons and routes are decided by the real `can()`.
 * - Real sign-in (D-04, `AUTH_PROVIDER=supabase`): the Supabase session of the request, verified
 *   with the Auth server, and the person's membership in the session's church or diocese
 *   (`actorFromSession()`).
 * - Otherwise: an anonymous visitor.
 *
 * Callers do not change between the modes. Tests can still install their own resolver with
 * `setActorResolver()`.
 */
export type ActorResolver = () => Actor | Promise<Actor>;

const ANONYMOUS: Actor = { kind: "anonymous" };

/**
 * Builds the policy actor from what the data says about a user (memberships and scopes). `null`
 * (no user, or no active membership in this context) is the anonymous visitor.
 */
export function actorFromIdentity(identity: DemoIdentity | null): Actor {
  if (identity === null) return ANONYMOUS;

  if (identity.kind === "org") {
    const { membership } = identity;
    return orgActor({
      orgId: identity.orgId,
      userId: identity.userId,
      personId: null,
      orgRoles: membership.roles,
      // `org_memberships`: a null scope column means "all" (SDD §25.7).
      categoryScopes: membership.categoryScopes ?? "*",
      parishScopes: membership.parishScopes ?? "*",
      links: identity.links.map((link) => ({
        tenantId: link.tenantId,
        status: link.status,
        delegatedCategoryKeys: link.categoryKeys.includes("*") ? "*" : link.categoryKeys,
      })),
    });
  }

  const { membership } = identity;
  const confidential = new Set(
    identity.hrCategories.filter((c) => c.confidential).map((c) => c.id),
  );
  return tenantActor({
    tenantId: identity.tenantId,
    userId: identity.userId,
    personId: identity.personId,
    websiteRoles: membership.role === null ? [] : [membership.role],
    workspaceRoles: membership.wsRoles,
    groupIds: membership.groupIds,
    leadTeamIds: identity.teamMembers.filter((m) => m.isLeader).map((m) => m.teamId),
    memberTeamIds: identity.teamMembers.map((m) => m.teamId),
    managedRoomIds: membership.roomIds,
    // One `hr_category_ids` column scopes both HR roles; the policy keeps them apart.
    hrCategoryIds: membership.hrCategoryIds.filter((id) => !confidential.has(id)),
    confidentialCategoryIds: membership.hrCategoryIds.filter((id) => confidential.has(id)),
    directReportPersonIds: identity.directReportPersonIds,
  });
}

/**
 * Whether a church member may handle pastoral requests (`can()` on the actor their membership
 * describes). Used to offer only valid assignees in the requests inbox (D-29); the one place
 * outside `actorFromIdentity()` that reads a membership's roles.
 */
export function memberMayHandleRequests(
  membership: Pick<Membership, "tenantId" | "userId" | "role" | "wsRoles" | "groupIds" | "active">,
): boolean {
  if (!membership.active) return false;
  const actor = tenantActor({
    tenantId: membership.tenantId,
    userId: membership.userId,
    personId: null,
    websiteRoles: membership.role === null ? [] : [membership.role],
    workspaceRoles: membership.wsRoles,
    groupIds: membership.groupIds,
  });
  return can(actor, "pastoralRequest.handle", { tenantId: membership.tenantId });
}

/**
 * The demo's platform operator (persona *Üzemeltető*): a `PlatformActor` with no church of its own.
 * Real operators sign in with Phase B auth, where this resolver looks the user up in the operator
 * list; until then the platform console is reachable in demo mode only.
 */
export const DEMO_OPERATOR: Actor = { kind: "platform", userId: "demo-operator" };

/** Why a signed-in person is not (yet) allowed to act. */
export type SessionBlock = "two_factor_setup" | "two_factor_prompt" | "choose_context";

/**
 * The actor of a verified real session (D-04), or why it is blocked:
 *
 * - no church/diocese chosen yet (several memberships): blocked until they choose;
 * - a role in `required` (per-role 2FA flag) without a verified second factor in this session:
 *   blocked until they enrol (no authenticator yet) or enter a code (`aal1` session).
 *
 * Only what the membership row says is used. Scopes that live in other tenant tables (team
 * leadership, HR categories, direct reports) stay empty until their BE slices load them in
 * tenant context, so a signed-in person can only ever have fewer permissions than the data
 * implies, never more.
 */
export function actorFromSession(
  auth: AuthenticatedRequest,
  required: ReadonlySet<string>,
): { readonly actor: Actor; readonly block: SessionBlock | null } {
  const { user, context } = auth;
  if (context === null) {
    const any = user.memberships.length + user.orgMemberships.length > 0;
    return { actor: ANONYMOUS, block: any ? "choose_context" : null };
  }
  let actor: Actor = ANONYMOUS;
  let roles: readonly string[] = [];
  if (context.kind === "tenant") {
    const m = user.memberships.find((x) => x.tenantId === context.tenantId);
    if (!m) return { actor: ANONYMOUS, block: null };
    roles = [...(m.role === null ? [] : [m.role]), ...m.wsRoles];
    actor = tenantActor({
      tenantId: m.tenantId,
      userId: user.userId,
      personId: null,
      websiteRoles: m.role === null ? [] : [m.role],
      workspaceRoles: m.wsRoles,
      groupIds: m.groupIds,
      memberTeamIds: m.teamIds,
      managedRoomIds: m.roomIds,
    });
  } else {
    const m = user.orgMemberships.find((x) => x.orgId === context.orgId);
    if (!m) return { actor: ANONYMOUS, block: null };
    roles = m.roles;
    actor = orgActor({
      orgId: m.orgId,
      userId: user.userId,
      personId: null,
      orgRoles: m.roles,
      categoryScopes: m.categoryScopes ?? "*",
      parishScopes: m.parishScopes ?? "*",
      // Diocesan links are tenant data; the org BE slice (S6) loads them. None until then.
      links: [],
    });
  }
  if (roles.some((r) => required.has(r)) && auth.level !== "aal2") {
    return {
      actor: ANONYMOUS,
      block: auth.hasTwoFactor ? "two_factor_prompt" : "two_factor_setup",
    };
  }
  return { actor, block: null };
}

/**
 * The verified real session of this request (D-04), or `null`. Loaded lazily: without real
 * sign-in (demo mode, tests) the Supabase and platform-database modules are never imported.
 */
async function authenticatedRequest(): Promise<AuthenticatedRequest | null> {
  if (!realAuthEnabled()) return null;
  const { getAuthenticatedRequest } = await import("@/server/auth/resolve");
  return getAuthenticatedRequest();
}

/** The real-session actor of this request, or `null` when there is no real session. */
async function realSessionActor(): Promise<{ actor: Actor; block: SessionBlock | null } | null> {
  const auth = await authenticatedRequest();
  return auth === null ? null : actorFromSession(auth, twoFactorRequiredRoles());
}

/**
 * Sign-in state for the auth screens: whether someone is signed in and what (if anything) they
 * must do before using the app.
 */
export async function getSessionStatus(): Promise<{
  readonly signedIn: boolean;
  readonly block: SessionBlock | null;
}> {
  const real = await realSessionActor();
  if (real === null) return { signedIn: false, block: null };
  return { signedIn: true, block: real.block };
}

const defaultResolver: ActorResolver = async () => {
  const demo = await getDemoState();
  if (demo === null) return (await realSessionActor())?.actor ?? ANONYMOUS;
  const { persona, contextId } = demo.selection;
  if (persona === "uzemelteto") return DEMO_OPERATOR;
  return actorFromIdentity(demoIdentity(demo.sessionId, persona, contextId));
};

let resolver: ActorResolver = defaultResolver;

/** Installs the resolver used by `getActor()` (tests; Phase B auth). */
export function setActorResolver(next: ActorResolver): void {
  resolver = next;
}

/** Restores the default resolver (demo persona, or anonymous); used by tests. */
export function resetActorResolver(): void {
  resolver = defaultResolver;
}

/**
 * Workspace roles of the acting church member, for the room booking auto-approval
 * (`ApprovalPolicy.autoApprove.roles`, SDD §23.2). Like `actorFromIdentity()` this is one of the
 * few places that read role lists; visibility and permissions still come from `can()`.
 */
export async function getActorWorkspaceRoles(): Promise<readonly string[]> {
  const actor = await getActor();
  return actor.kind === "tenant" ? actor.workspaceRoles : [];
}

/** The actor of the current request. */
export async function getActor(): Promise<Actor> {
  return resolver();
}

/**
 * Tenant (church) or organization (diocese) context of the current request — never both
 * (SDD §25.7). Demo mode: the church or diocese chosen in the switcher. Otherwise the demo's
 * default church until host-based tenant resolution arrives (D-03).
 */
export type RequestContext =
  | { readonly tenantId: string; readonly orgId?: undefined }
  | { readonly orgId: string; readonly tenantId?: undefined };

export async function getRequestContext(): Promise<RequestContext> {
  // A generated demo site is one virtual church (no tenant row).
  if (await getDraftSite()) return { tenantId: DRAFT_TENANT_ID };
  const demo = await getDemoState();
  if (demo === null) {
    // Real sign-in (D-04): the session's church or diocese.
    const context = (await authenticatedRequest())?.context;
    if (context) {
      return context.kind === "tenant" ? { tenantId: context.tenantId } : { orgId: context.orgId };
    }
  }
  return requestContextFrom(demo);
}

/**
 * The request context for a request's demo state — the one place that decides which church a
 * request is for, shared by `getRequestContext()` and the proxy (`siteConfigForRequest()`). Host-based
 * resolution (D-03) replaces this; its callers do not change.
 */
export function requestContextFrom(
  demo: Pick<DemoState, "directory" | "selection"> | null,
): RequestContext {
  if (demo === null) return { tenantId: demoDirectory().defaultTenantId };
  const context = contextOf(demo.directory, demo.selection.contextId);
  return context.kind === "org" ? { orgId: context.id } : { tenantId: context.id };
}

/**
 * The people who hold the leader role (*Vezető*) in a church — used to resolve `role: leader`
 * approval steps (D-72). Like `memberMayHandleRequests`, one of the few places that read a
 * membership's roles.
 */
export function leaderPersonIds(
  members: readonly Pick<Membership, "userId" | "wsRoles" | "active">[],
  people: readonly { id: string; userId: string | null }[],
): string[] {
  const leaders = new Set(
    members.filter((m) => m.active && m.wsRoles.includes("leader")).map((m) => m.userId),
  );
  return people.filter((p) => p.userId !== null && leaders.has(p.userId)).map((p) => p.id);
}
