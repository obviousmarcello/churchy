import "server-only";

import type { EntitlementSources, OrgRole } from "@churchy/contracts";
import { readEntitlementSources } from "@churchy/db/platform";
import { getPlatformDb, type PlatformDb, type PlatformQueryable } from "./client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string): boolean => UUID.test(value);

export interface PlatformProfile {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly twoFactorEnabled: boolean;
  readonly lastLoginAt: Date | null;
  /** Diocesan memberships (`org_memberships`); church memberships need a tenant context. */
  readonly orgMemberships: readonly {
    readonly orgId: string;
    readonly roles: readonly OrgRole[];
    readonly categoryScopes: readonly string[] | null;
    readonly parishScopes: readonly string[] | null;
  }[];
}

/** The profile of a Supabase auth user, or `null` (no profile yet, or not a uuid). */
export async function getProfileByAuthUser(
  authUserId: string,
  db?: PlatformQueryable,
): Promise<PlatformProfile | null> {
  if (!isUuid(authUserId)) return null;
  const source = db ?? (await getPlatformDb());
  const profile = (
    await source.query<{
      id: string;
      email: string;
      name: string;
      two_factor_enabled: boolean;
      last_login_at: Date | null;
    }>("select id, email, name, two_factor_enabled, last_login_at from profiles where id = $1", [
      authUserId,
    ])
  ).rows[0];
  if (!profile) return null;
  const memberships = (
    await source.query<{
      org_id: string;
      roles: string[];
      category_scopes: string[] | null;
      parish_scopes: string[] | null;
    }>(
      `select org_id, roles::text[] as roles, category_scopes, parish_scopes::text[] as parish_scopes
       from org_memberships where user_id = $1 order by org_id`,
      [authUserId],
    )
  ).rows;
  return {
    id: profile.id,
    email: profile.email,
    name: profile.name,
    twoFactorEnabled: profile.two_factor_enabled,
    lastLoginAt: profile.last_login_at,
    orgMemberships: memberships.map((m) => ({
      orgId: m.org_id,
      roles: m.roles as OrgRole[],
      categoryScopes: m.category_scopes,
      parishScopes: m.parish_scopes,
    })),
  };
}

/**
 * The inputs of `entitlements(tenant)` for a church (website plan, workspace add-on, the diocesan
 * deal in force today), read through the platform role. `null` when the tenant (or its plan)
 * does not exist or the id is not a uuid. Only `entitlements()` interprets the result. The query
 * lives in `@churchy/db/platform` and is shared with the DB adapter's `billing` repository.
 */
export async function getEntitlementsRow(
  tenantId: string,
  db?: PlatformQueryable,
): Promise<EntitlementSources | null> {
  if (!isUuid(tenantId)) return null;
  return readEntitlementSources(db ?? (await getPlatformDb()), tenantId);
}

/** Churches for the operator's target list (id and name only). */
export async function listTenantOptions(
  dbOverride?: Pick<PlatformDb, "query">,
): Promise<{ id: string; name: string }[]> {
  const db = dbOverride ?? (await getPlatformDb());
  const res = await db.query<{ id: string; name: string }>(
    "select id, name from tenants where status = 'active' order by name collate \"hu-HU-x-icu\" limit 500",
  );
  return res.rows;
}
