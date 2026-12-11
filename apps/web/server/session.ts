import { cache } from "react";
import type { Actor } from "@churchy/policy";
import { can, orgActor, tenantActor } from "@churchy/policy";
import type { TenantActor } from "@churchy/policy";
import type { Ctx, Membership, Repositories } from "@churchy/contracts";
import { contextOf } from "@/lib/demo/personas";
import { demoDirectory, demoIdentity, type DemoIdentity } from "@/server/data-adapters";
import { getDraftSite } from "@/server/draft-site";
import { DRAFT_TENANT_ID } from "@/server/site-builder/draft-site";
import { getDemoState, type DemoState } from "@/server/demo";
import { supabaseAuthConfigured } from "@/server/supabase-config";
import type { SupabaseSession } from "@/server/supabase-auth";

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
 * - Real mode (not demo, Supabase Auth + platform database configured): the verified Supabase
 *   session decides. A platform operator (`platform_operators`) is a `PlatformActor`; anyone else
 *   is the tenant actor of their active `memberships` row; no session or no account is anonymous.
 *   Where TOTP is mandatory (SDD §13: operators, church owners/admins, leaders, HR roles) the
 *   actor exists only for an `aal2` session, otherwise the person is anonymous until they pass the
 *   second step (`/belepes/ketlepcsos`).
 * - Otherwise: an anonymous visitor.
 *
 * Tests can install their own resolver with `setActorResolver()`.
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
 * Whether a church member may approve worship plans (`can()` on the actor their membership
 * describes). Used to find who to notify when a plan goes to review (D-68); the music leader's
 * approval right is off here, like on the plan page.
 */
export function memberMayApprovePlans(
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
  return can(actor, "servicePlan.approve", {
    tenantId: membership.tenantId,
    teamId: null,
    musicLeaderMayApprove: false,
  });
}

/**
 * The demo's platform operator (persona *Üzemeltető*): a `PlatformActor` with no church of its own.
 * Real operators sign in with Phase B auth, where this resolver looks the user up in the operator
 * list; until then the platform console is reachable in demo mode only.
 */
export const DEMO_OPERATOR: Actor = { kind: "platform", userId: "demo-operator" };

/** The signed-in person's account: their actor at full assurance and whether TOTP is mandatory. */
export interface SignedInAccount {
  readonly actor: Actor;
  readonly mfaRequired: boolean;
  /** The church the person works in (`null` for a platform operator). */
  readonly tenantId: string | null;
}

/** Workspace roles that must use TOTP besides owners and admins (SDD §13, §28). */
const MFA_WORKSPACE_ROLES: readonly string[] = ["leader", "hrHandler", "confidentialHandler"];

/**
 * What the database says about a Supabase user: a platform operator, a member of a church, or
 * nobody (`null`). Does not look at the session's assurance level; see {@link resolveSessionActor}.
 */
export async function accountForSupabaseUser(userId: string): Promise<SignedInAccount | null> {
  // Loaded on demand: both are server-only modules that demo mode and plain tests never need.
  const { getActiveMembership, isPlatformOperator, platformDbEnabled } =
    await import("@/server/platform-db");
  if (!platformDbEnabled()) return null;
  if (await isPlatformOperator(userId)) {
    return { actor: { kind: "platform", userId }, mfaRequired: true, tenantId: null };
  }
  const membership = await getActiveMembership(userId);
  if (membership === null) return null;
  const mfaRequired =
    membership.role === "owner" ||
    membership.role === "admin" ||
    membership.wsRoles.some((r) => MFA_WORKSPACE_ROLES.includes(r));
  const actor = actorFromIdentity({
    kind: "tenant",
    tenantId: membership.tenantId,
    userId,
    // `people` is tenant data the platform role cannot read: linked to the user in a later step.
    personId: null,
    membership: {
      tenantId: membership.tenantId,
      userId,
      role: membership.role,
      groupIds: [...membership.groupIds],
      wsRoles: [...membership.wsRoles],
      teamIds: [...membership.teamIds],
      roomIds: [...membership.roomIds],
      // HR categories need the tenant's `hr_categories` to split confidential ones: none until then.
      hrCategoryIds: [],
      active: true,
      invitedAt: null,
      createdAt: new Date(0).toISOString(),
    },
    teamMembers: [],
    directReportPersonIds: [],
    hrCategories: [],
  });
  return { actor, mfaRequired, tenantId: membership.tenantId };
}

/** The actor of a verified Supabase session: anonymous without an account or the required `aal2`. */
export async function resolveSessionActor(session: SupabaseSession | null): Promise<Actor> {
  if (session === null) return ANONYMOUS;
  const account = await accountForSupabaseUser(session.userId);
  if (account === null) return ANONYMOUS;
  if (account.mfaRequired && session.level !== "aal2") return ANONYMOUS;
  return account.actor;
}

const realActor = cache(async (): Promise<Actor> => {
  try {
    const { getSupabaseSession } = await import("@/server/supabase-auth");
    return await resolveSessionActor(await getSupabaseSession());
  } catch {
    return ANONYMOUS; // a failing lookup grants nothing
  }
});

const defaultResolver: ActorResolver = async () => {
  const demo = await getDemoState();
  if (demo === null) return supabaseAuthConfigured() ? realActor() : ANONYMOUS;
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
  if (demo === null && supabaseAuthConfigured()) {
    // Real mode: the signed-in member's church (host-based resolution, D-03, comes later).
    const actor = await getActor();
    if (actor.kind === "tenant") return { tenantId: actor.tenantId };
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

/** A church member as the policy sees them, for work done without their session. */
export interface MemberActor {
  readonly personId: string;
  readonly userId: string;
  readonly actor: TenantActor;
}

/**
 * The policy actors of the church's active members (optionally of one person), built the way
 * `actorFromIdentity()` builds them for a session: membership roles and scopes, team memberships,
 * direct reports and the confidential split of HR categories. Background work (HR notifications,
 * the personal iCal feed, whose clients have no session) asks `can()` about THESE actors instead
 * of inspecting roles, so a notification or a feed never reaches further than the person's own
 * session would. One of the few places that read a membership's roles, with `actorFromIdentity()`.
 */
export async function tenantMemberActors(
  repos: Repositories,
  ctx: Ctx,
  only?: { personId: string },
): Promise<MemberActor[]> {
  const tenantId = ctx.tenantId;
  if (tenantId === undefined) return [];
  const [members, people, teamMembers, categories, profiles] = await Promise.all([
    repos.members.list(ctx),
    repos.people.list(ctx, only === undefined ? { active: true } : { ids: [only.personId] }),
    repos.teams.listMembers(ctx, only === undefined ? {} : { personId: only.personId }),
    repos.hr.listCategories(ctx),
    repos.absences.listStaffProfiles(ctx),
  ]);
  const confidential = new Set(categories.filter((c) => c.confidential).map((c) => c.id));
  const memberOf = new Map(members.filter((m) => m.active).map((m) => [m.userId, m] as const));
  const out: MemberActor[] = [];
  for (const person of people) {
    if (person.userId === null || !person.active) continue;
    const membership = memberOf.get(person.userId);
    if (membership === undefined) continue;
    const teamsOfPerson = teamMembers.filter((m) => m.personId === person.id);
    out.push({
      personId: person.id,
      userId: person.userId,
      actor: tenantActor({
        tenantId,
        userId: person.userId,
        personId: person.id,
        websiteRoles: membership.role === null ? [] : [membership.role],
        workspaceRoles: membership.wsRoles,
        groupIds: membership.groupIds,
        leadTeamIds: teamsOfPerson.filter((m) => m.isLeader).map((m) => m.teamId),
        memberTeamIds: teamsOfPerson.map((m) => m.teamId),
        managedRoomIds: membership.roomIds,
        hrCategoryIds: membership.hrCategoryIds.filter((id) => !confidential.has(id)),
        confidentialCategoryIds: membership.hrCategoryIds.filter((id) => confidential.has(id)),
        directReportPersonIds: profiles
          .filter((p) => p.managerPersonId === person.id)
          .map((p) => p.personId),
      }),
    });
  }
  return out;
}
