/**
 * DB adapter of module `members` (`MembershipRepo`, SDD §8.2, §21.2, D-26, D-52): the users of a
 * tenant and their website/workspace roles.
 *
 * Two connections (see `platform-base.ts`):
 * - `churchy_app` serves the tenant table `memberships` (`tenant_isolation`);
 * - the platform role serves the platform table `profiles` (the login identity: e-mail, name,
 *   2FA state) and the cross-church `listOwnMemberships` (active rows of the signed-in user,
 *   migration 0034). It reads profiles only for the ids of this tenant's memberships.
 *
 * `invite` creates the identity of an unknown e-mail address through the injected
 * `UserProvisioner` (Supabase Auth admin, D-04): `auth.users` belongs to Supabase, and the invite
 * e-mail is sent by it, not by this adapter. An address that already has a profile is simply added
 * to the church.
 *
 * Invariant: a tenant keeps at least one **active owner**. The rows involved (the target and all
 * active owners) are locked in `user_id` order in one transaction, so two concurrent demotions of
 * different owners cannot both pass the check and cannot deadlock.
 */
import {
  ContractError,
  InviteMemberInputSchema,
  UpdateMembershipInputSchema,
  conflict,
  ctxScope,
  huCollator,
  isAnonymous,
  parseInput,
  requireTenantId,
  type Ctx,
  type Member,
  type Membership,
  type MembershipRepo,
  type TenantRole,
  type User,
  type WorkspaceRole,
} from "@churchy/contracts";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { memberships, profiles } from "../schema";
import { asUuid, expectRow, isoInstant, isoInstantOrNull, requireUuid } from "./base";
import type { DbDeps } from "./platform-base";
import { requireUuids, staffRead } from "./shared";

type MembershipRow = typeof memberships.$inferSelect;
type ProfileRow = typeof profiles.$inferSelect;

function toMembership(row: MembershipRow): Membership {
  return {
    tenantId: row.tenantId,
    userId: row.userId,
    role: row.role as TenantRole | null, // the pg enum is generated from TenantRoleSchema
    groupIds: row.groupIds,
    wsRoles: row.wsRoles as WorkspaceRole[],
    teamIds: row.teamIds,
    roomIds: row.roomIds,
    hrCategoryIds: row.hrCategoryIds,
    active: row.active,
    invitedAt: isoInstantOrNull(row.invitedAt),
    createdAt: isoInstant(row.createdAt),
  };
}

function toUser(row: ProfileRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    twoFactorEnabled: row.twoFactorEnabled,
    lastLoginAt: isoInstantOrNull(row.lastLoginAt),
  };
}

const isActiveOwner = (m: { role: string | null; active: boolean }) =>
  m.active && m.role === "owner";

/** The ctx's tenant for a write: `CONTEXT` without one, `FORBIDDEN` for anonymous visitors. */
function writeTenantOf(ctx: Ctx): string {
  const tenantId = requireTenantId(ctx);
  if (isAnonymous(ctx)) {
    throw new ContractError("FORBIDDEN", "Anonymous visitors cannot change data");
  }
  return tenantId;
}

export function dbMembers({ base, platform, provisionUser }: DbDeps): MembershipRepo {
  /** Profiles by id, through the platform role (a platform table). */
  const profilesOf = async (ctx: Ctx, ids: readonly string[]): Promise<Map<string, User>> => {
    if (ids.length === 0) return new Map();
    const rows = await platform.run(ctx, (tx) =>
      tx
        .select()
        .from(profiles)
        .where(inArray(profiles.id, [...ids])),
    );
    return new Map(rows.map((r) => [r.id, toUser(r)]));
  };

  const withUsers = async (ctx: Ctx, rows: readonly MembershipRow[]): Promise<Member[]> => {
    const users = await profilesOf(
      ctx,
      rows.map((r) => r.userId),
    );
    return rows.map((row) => {
      const user = users.get(row.userId);
      if (user === undefined) {
        throw new ContractError("NOT_FOUND", `User ${row.userId} not found`, {
          details: { entity: "User" },
        });
      }
      return { ...toMembership(row), user };
    });
  };

  /** The profile id of an e-mail address (case-insensitive), if the address has one. */
  const profileIdByEmail = async (ctx: Ctx, email: string): Promise<string | null> => {
    const rows = await platform.run(ctx, (tx) =>
      tx
        .select({ id: profiles.id })
        .from(profiles)
        .where(sql`lower(${profiles.email}) = ${email}`)
        .limit(1),
    );
    return rows[0]?.id ?? null;
  };

  return {
    async list(ctx) {
      const rows = await staffRead(base, ctx, [] as MembershipRow[], (tx, tenantId) =>
        tx.select().from(memberships).where(eq(memberships.tenantId, tenantId)),
      );
      const members = await withUsers(ctx, rows);
      return members.sort(
        (a, b) => huCollator.compare(a.user.name, b.user.name) || a.userId.localeCompare(b.userId),
      );
    },
    async get(ctx, userId) {
      const uuid = asUuid(userId);
      const rows = await staffRead(base, ctx, [] as MembershipRow[], (tx, tenantId) =>
        uuid === null
          ? Promise.resolve([])
          : tx
              .select()
              .from(memberships)
              .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, uuid))),
      );
      return (await withUsers(ctx, rows))[0] ?? null;
    },
    async invite(ctx, input) {
      const tenantId = writeTenantOf(ctx);
      const data = parseInput(InviteMemberInputSchema, input);
      const email = data.email.trim().toLowerCase();
      let userId = await profileIdByEmail(ctx, email);
      if (userId === null) {
        if (provisionUser === undefined) {
          throw new Error(
            "Inviting an unknown e-mail address needs a user provisioner (Supabase Auth admin, D-04)",
          );
        }
        userId = (await provisionUser({ email, name: data.name })).userId;
        // The auth trigger normally created the profile; make sure it exists with the invited name.
        await platform.run(ctx, (tx) =>
          tx
            .insert(profiles)
            .values({ id: requireUuid(userId as string, "User"), email, name: data.name })
            .onConflictDoNothing({ target: profiles.id }),
        );
      }
      const row = await base.write(ctx, async (tx) =>
        expectRow(
          await tx
            .insert(memberships)
            .values({
              tenantId,
              userId: requireUuid(userId, "User"),
              role: data.role,
              groupIds: requireUuids(data.groupIds, "Group"),
              wsRoles: data.wsRoles,
              teamIds: requireUuids(data.teamIds, "Team"),
              roomIds: requireUuids(data.roomIds, "Room"),
              hrCategoryIds: requireUuids(data.hrCategoryIds, "HrCategory"),
              invitedAt: sql`now()`,
            })
            .returning(),
          "Membership",
          "new",
        ),
      );
      return (await withUsers(ctx, [row]))[0] as Member;
    },
    async update(ctx, userId, patch) {
      const row = await base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(userId, "Membership");
        const data = parseInput(UpdateMembershipInputSchema, patch);
        // Lock the target and every active owner, in a fixed order (no deadlock between owners).
        const locked = await tx
          .select()
          .from(memberships)
          .where(
            and(
              eq(memberships.tenantId, tenantId),
              or(
                eq(memberships.userId, uuid),
                and(eq(memberships.role, "owner"), eq(memberships.active, true)),
              ),
            ),
          )
          .orderBy(asc(memberships.userId))
          .for("update");
        const current = expectRow(
          locked.filter((m) => m.userId === uuid),
          "Membership",
          userId,
        );
        const values = {
          ...(data.role !== undefined && { role: data.role }),
          ...(data.groupIds !== undefined && { groupIds: requireUuids(data.groupIds, "Group") }),
          ...(data.wsRoles !== undefined && { wsRoles: data.wsRoles }),
          ...(data.teamIds !== undefined && { teamIds: requireUuids(data.teamIds, "Team") }),
          ...(data.roomIds !== undefined && { roomIds: requireUuids(data.roomIds, "Room") }),
          ...(data.hrCategoryIds !== undefined && {
            hrCategoryIds: requireUuids(data.hrCategoryIds, "HrCategory"),
          }),
          ...(data.active !== undefined && { active: data.active }),
        };
        const next = { ...current, ...values };
        if (isActiveOwner(current) && !isActiveOwner(next)) {
          const others = locked.filter((m) => m.userId !== uuid && isActiveOwner(m));
          if (others.length === 0) throw conflict("A tenant needs at least one active owner");
        }
        if (Object.keys(values).length === 0) return current;
        const rows = await tx
          .update(memberships)
          .set(values)
          .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, uuid)))
          .returning();
        return expectRow(rows, "Membership", userId);
      });
      return (await withUsers(ctx, [row]))[0] as Member;
    },
    async listOwnMemberships(ctx) {
      ctxScope(ctx); // CONTEXT for a malformed ctx, before any connection is taken
      if (isAnonymous(ctx)) return [];
      const userId = asUuid(ctx.actor.userId);
      if (userId === null) return [];
      // Across churches, so through the platform role (active memberships only, migration 0034).
      const rows = await platform.run(ctx, (tx) =>
        tx
          .select()
          .from(memberships)
          .where(eq(memberships.userId, userId))
          .orderBy(asc(memberships.createdAt), asc(memberships.tenantId)),
      );
      return rows.map(toMembership);
    },
  };
}
