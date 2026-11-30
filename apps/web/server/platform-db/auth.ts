import "server-only";

import type { OrgRole, TenantRole, WorkspaceRole } from "@churchy/contracts";
import { getPlatformDb, type PlatformDb, type PlatformQueryable } from "./client";
import { isUuid } from "./queries";

/**
 * The sign-in layer's database access (D-04, migration 0030_auth), through `churchy_platform`.
 * Everything about one person runs in a transaction that first sets `app.auth_user_id`: the
 * policies admit only that user's own membership rows and profile row, so a bug here cannot read
 * or change anybody else's.
 */

type Db = Pick<PlatformDb, "query" | "transaction">;
const source = async (db?: Db): Promise<Db> => db ?? (await getPlatformDb());

/** Runs `fn` with `app.auth_user_id` set for the transaction. */
async function asUser<T>(
  userId: string,
  db: Db | undefined,
  fn: (tx: PlatformQueryable) => Promise<T>,
): Promise<T> {
  if (!isUuid(userId)) throw new Error("auth: not a user id");
  return (await source(db)).transaction(async (tx) => {
    await tx.query("select set_config('app.auth_user_id', $1, true)", [userId]);
    return fn(tx);
  });
}

/**
 * Counts one attempt for `key` and says whether it is allowed (`auth_rate_limit_take()`: at most
 * `limit` attempts per `windowSeconds`, the next one is refused).
 */
export async function takeAuthAttempt(
  key: string,
  limit: number,
  windowSeconds: number,
  db?: Db,
): Promise<boolean> {
  const res = await (
    await source(db)
  ).query<{ ok: boolean }>("select auth_rate_limit_take($1, $2, $3) as ok", [
    key,
    limit,
    windowSeconds,
  ]);
  return res.rows[0]?.ok === true;
}

/** One church membership of the signed-in user, with what the policy actor needs. */
export interface SessionMembership {
  readonly tenantId: string;
  readonly role: TenantRole | null;
  readonly wsRoles: readonly WorkspaceRole[];
  readonly groupIds: readonly string[];
  readonly teamIds: readonly string[];
  readonly roomIds: readonly string[];
}

export interface SessionOrgMembership {
  readonly orgId: string;
  readonly roles: readonly OrgRole[];
  readonly categoryScopes: readonly string[] | null;
  readonly parishScopes: readonly string[] | null;
}

export interface SessionUser {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly twoFactorEnabled: boolean;
  /** Active church memberships only. */
  readonly memberships: readonly SessionMembership[];
  readonly orgMemberships: readonly SessionOrgMembership[];
}

/**
 * The profile and active memberships of a signed-in Supabase user, or `null` when there is no
 * profile (an auth account without a Churchy profile is a visitor).
 */
export async function loadSessionUser(userId: string, db?: Db): Promise<SessionUser | null> {
  if (!isUuid(userId)) return null;
  return asUser(userId, db, async (tx) => {
    const profile = (
      await tx.query<{ id: string; email: string; name: string; two_factor_enabled: boolean }>(
        "select id, email, name, two_factor_enabled from profiles where id = $1",
        [userId],
      )
    ).rows[0];
    if (!profile) return null;
    const memberships = (
      await tx.query<{
        tenant_id: string;
        role: TenantRole | null;
        ws_roles: WorkspaceRole[];
        group_ids: string[];
        team_ids: string[];
        room_ids: string[];
      }>(
        `select tenant_id, role, ws_roles::text[] as ws_roles, group_ids, team_ids, room_ids
         from memberships where user_id = $1 and active order by tenant_id`,
        [userId],
      )
    ).rows;
    const orgs = (
      await tx.query<{
        org_id: string;
        roles: OrgRole[];
        category_scopes: string[] | null;
        parish_scopes: string[] | null;
      }>(
        `select org_id, roles::text[] as roles, category_scopes, parish_scopes::text[] as parish_scopes
         from org_memberships where user_id = $1 order by org_id`,
        [userId],
      )
    ).rows;
    return {
      userId: profile.id,
      email: profile.email,
      name: profile.name,
      twoFactorEnabled: profile.two_factor_enabled,
      memberships: memberships.map((m) => ({
        tenantId: m.tenant_id,
        role: m.role,
        wsRoles: m.ws_roles,
        groupIds: m.group_ids,
        teamIds: m.team_ids,
        roomIds: m.room_ids,
      })),
      orgMemberships: orgs.map((o) => ({
        orgId: o.org_id,
        roles: o.roles,
        categoryScopes: o.category_scopes,
        parishScopes: o.parish_scopes,
      })),
    };
  });
}

/** Records a successful sign-in on the user's own profile row. */
export async function recordSignIn(userId: string, db?: Db): Promise<void> {
  await asUser(userId, db, (tx) =>
    tx.query("update profiles set last_login_at = now(), updated_at = now() where id = $1", [
      userId,
    ]),
  );
}

/** Mirrors the Supabase MFA state on the user's own profile row. */
export async function setTwoFactorEnabled(
  userId: string,
  enabled: boolean,
  db?: Db,
): Promise<void> {
  await asUser(userId, db, (tx) =>
    tx.query("update profiles set two_factor_enabled = $2, updated_at = now() where id = $1", [
      userId,
      enabled,
    ]),
  );
}

/** Replaces the user's recovery codes with new hashes (enrolment, regeneration). */
export async function replaceRecoveryCodes(
  userId: string,
  hashes: readonly string[],
  db?: Db,
): Promise<void> {
  await asUser(userId, db, async (tx) => {
    await tx.query("delete from auth_recovery_codes where user_id = $1", [userId]);
    for (const hash of hashes) {
      await tx.query("insert into auth_recovery_codes (user_id, code_hash) values ($1, $2)", [
        userId,
        hash,
      ]);
    }
  });
}

/** The user's unused recovery codes (id + hash). */
export async function unusedRecoveryCodes(
  userId: string,
  db?: Db,
): Promise<{ id: string; hash: string }[]> {
  return asUser(userId, db, async (tx) =>
    (
      await tx.query<{ id: string; code_hash: string }>(
        "select id, code_hash from auth_recovery_codes where user_id = $1 and used_at is null",
        [userId],
      )
    ).rows.map((r) => ({ id: r.id, hash: r.code_hash })),
  );
}

/** Marks a recovery code used; `false` when it was already used (a concurrent second use). */
export async function useRecoveryCode(userId: string, codeId: string, db?: Db): Promise<boolean> {
  return asUser(userId, db, async (tx) => {
    const res = await tx.query(
      "update auth_recovery_codes set used_at = now() where id = $1 and user_id = $2 and used_at is null",
      [codeId, userId],
    );
    return res.rowCount === 1;
  });
}

/** Deletes all recovery codes of the user (2FA turned off). */
export async function deleteRecoveryCodes(userId: string, db?: Db): Promise<void> {
  await asUser(userId, db, (tx) =>
    tx.query("delete from auth_recovery_codes where user_id = $1", [userId]),
  );
}

/** Names of the churches / dioceses a person may switch between (context chooser). */
export async function contextNames(
  tenantIds: readonly string[],
  orgIds: readonly string[],
  db?: Db,
): Promise<{ tenants: Map<string, string>; orgs: Map<string, string> }> {
  const d = await source(db);
  const ids = (list: readonly string[]) => list.filter(isUuid);
  const tenants = ids(tenantIds).length
    ? (
        await d.query<{ id: string; name: string }>(
          "select id, name from tenants where id = any($1::uuid[])",
          [ids(tenantIds)],
        )
      ).rows
    : [];
  const orgs = ids(orgIds).length
    ? (
        await d.query<{ id: string; name: string }>(
          "select id, name from organizations where id = any($1::uuid[])",
          [ids(orgIds)],
        )
      ).rows
    : [];
  return {
    tenants: new Map(tenants.map((r) => [r.id, r.name])),
    orgs: new Map(orgs.map((r) => [r.id, r.name])),
  };
}
