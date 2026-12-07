/**
 * The platform side of the DB adapter (SDD §4.2). `tenants`, `plans`, `deals`, `billing_accounts`,
 * `subscriptions` and `invoices` are platform tables: `churchy_app` has no grant on them and never
 * gets one. The repositories that serve them (`tenants`, `billing`) therefore run on a second
 * connection of the platform role `churchy_platform` (`DATABASE_URL_PLATFORM`), through the very
 * same adapter base — one transaction per call, `app.tenant_id` / `app.org_id` set from the Ctx,
 * ctx validation and error mapping. Migration 0030 keys every write policy of that role on the
 * declared context, so a bug in a query still cannot reach another church.
 */
import type pg from "pg";
import { sql } from "drizzle-orm";
import type { Db, Tx } from "../client";
import { assertPlatformRole, type EntitlementsQueryable } from "../platform";
import {
  createDbAdapterBase,
  type DbAdapterBase,
  type DbAdapterOptions,
  type DbSource,
  type UserProvisioner,
  type PayloadEncryptor,
} from "./base";

/** What a repository builder gets: the app-role base and the platform-role base. */
export interface DbDeps {
  /** `churchy_app`: tenant tables. */
  base: DbAdapterBase;
  /** `churchy_platform`: platform tables, bound to the ctx's declared tenant/organization. */
  platform: DbAdapterBase;
  /** Creates auth users for `members.invite` (see `UserProvisioner`). */
  provisionUser?: UserProvisioner;
  /** D-30 encryption, when configured (repositories that store ciphertext fail closed without). */
  encryptor?: PayloadEncryptor;
}

/** Fails unless the connection is the platform role (not a superuser/BYPASSRLS role, no app rights). */
export async function assertPlatformRoleOf(db: Db): Promise<void> {
  await assertPlatformRole((db as unknown as { $client: pg.Pool }).$client);
}

/**
 * The platform base. Without a platform database (`DATABASE_URL_PLATFORM` unset) every call fails
 * with a clear configuration error instead of silently using the app role.
 */
export function createPlatformAdapterBase(
  source: DbSource | undefined,
  options: DbAdapterOptions = {},
): DbAdapterBase {
  if (source === undefined) {
    const missing = async (): Promise<never> => {
      throw new Error(
        "The tenants, billing and members DB repositories need the platform database (DATABASE_URL_PLATFORM)",
      );
    };
    return { run: missing, read: missing, write: missing };
  }
  return createDbAdapterBase(source, { ...options, verifyRole: assertPlatformRoleOf });
}

/**
 * `$1`-style SQL text and its values as a drizzle `sql`, so a transaction can run the shared
 * entitlement query (`readEntitlementSources`) that `apps/web/server/platform-db` also uses.
 * Values are bound parameters; arrays stay one parameter (`= any($1::text[])`).
 */
function toSql(text: string, values: readonly unknown[]) {
  const parts = text.split(/\$(\d+)/);
  return sql.join(
    parts.map((part, index) =>
      index % 2 === 0 ? sql.raw(part) : sql.param(values[Number(part) - 1]),
    ),
    sql.raw(""),
  );
}

/** A transaction as the query interface of the shared platform queries. */
export function queryableOf(tx: Tx): EntitlementsQueryable {
  return {
    async query<R>(text: string, values: readonly unknown[] = []) {
      const result = await tx.execute(toSql(text, values));
      return { rows: result.rows as R[] };
    },
  };
}
