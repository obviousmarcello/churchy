import "server-only";

import type { TenantRole, WorkspaceRole } from "@churchy/contracts";
import { getPlatformDb, type PlatformQueryable } from "./client";
import { isUuid } from "./queries";

/**
 * What the session resolver needs to know about a signed-in Supabase user (migration
 * 0032_platform_operators): is the user a platform operator, and which church do they belong to.
 * Read through the platform role; only `memberships.active` rows are visible to it.
 */

/** Whether the Supabase user is a platform operator (`platform_operators`). */
export async function isPlatformOperator(userId: string, db?: PlatformQueryable): Promise<boolean> {
  if (!isUuid(userId)) return false;
  const source = db ?? (await getPlatformDb());
  const { rows } = await source.query<{ user_id: string }>(
    "select user_id from platform_operators where user_id = $1",
    [userId],
  );
  return rows.length > 0;
}

export interface ActiveMembership {
  readonly tenantId: string;
  readonly userId: string;
  readonly role: TenantRole | null;
  readonly wsRoles: readonly WorkspaceRole[];
  readonly groupIds: readonly string[];
  readonly teamIds: readonly string[];
  readonly roomIds: readonly string[];
  readonly hrCategoryIds: readonly string[];
}

/**
 * The user's active church membership, or `null`. A person in several churches gets the first one
 * by id (choosing a church is a later step); the platform role cannot read `memberships.created_at`.
 */
export async function getActiveMembership(
  userId: string,
  db?: PlatformQueryable,
): Promise<ActiveMembership | null> {
  if (!isUuid(userId)) return null;
  const source = db ?? (await getPlatformDb());
  const row = (
    await source.query<{
      tenant_id: string;
      user_id: string;
      role: TenantRole | null;
      ws_roles: WorkspaceRole[];
      group_ids: string[];
      team_ids: string[];
      room_ids: string[];
      hr_category_ids: string[];
    }>(
      `select tenant_id, user_id, role::text as role, ws_roles::text[] as ws_roles, group_ids,
              team_ids, room_ids, hr_category_ids
       from memberships where user_id = $1 and active order by tenant_id limit 1`,
      [userId],
    )
  ).rows[0];
  if (!row) return null;
  return {
    tenantId: row.tenant_id,
    userId: row.user_id,
    role: row.role,
    wsRoles: row.ws_roles,
    groupIds: row.group_ids,
    teamIds: row.team_ids,
    roomIds: row.room_ids,
    hrCategoryIds: row.hr_category_ids,
  };
}
