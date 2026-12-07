/**
 * `@churchy/db/register` — registers the DB adapter with the contracts registry (SDD §4.4).
 * Imported only by the app's composition root (`apps/web/server/data-adapters.ts`, lint rule).
 *
 * Registering does not connect: the pools are created the first time a module switched to the DB
 * adapter (`DATA_ADAPTER_<MODULE>=db`) is used — `DATABASE_URL` (role `churchy_app`) and, for the
 * `tenants`, `billing` and `members` modules, `DATABASE_URL_PLATFORM` (role `churchy_platform`: plans,
 * subscriptions, deals and the tenant row are platform tables, SDD §4.2). Modules without a DB
 * adapter have no `db` factory; selecting `db` for them is a configuration error reported by the
 * registry (`unavailableModules`). Selecting `db` for `tenants`, `billing` or `members` without
 * `DATABASE_URL_PLATFORM` fails here, at start-up.
 */
import { registerAdapter, selectAdapter } from "@churchy/contracts";
import {
  PLATFORM_DB_MODULES,
  dbRepositoryFactories,
  type DbSource,
  type UserProvisioner,
} from "./adapter";
import { createDb, createPool, type Db } from "./client";
import { PLATFORM_URL_ENV, createPlatformPool, platformDatabaseUrl } from "./platform";

const DB_KEY = Symbol.for("churchy.db.appDb");
const PLATFORM_DB_KEY = Symbol.for("churchy.db.platformDb");
type GlobalWithDb = typeof globalThis & { [DB_KEY]?: Db; [PLATFORM_DB_KEY]?: Db };

/**
 * The app's database, created lazily from `DATABASE_URL` (the `churchy_app` role) and kept on
 * `globalThis` so dev hot reloads reuse one pool.
 */
export function appDb(): Db {
  const global = globalThis as GlobalWithDb;
  global[DB_KEY] ??= createDb(createPool());
  return global[DB_KEY];
}

/** Pool size of the adapter's platform connection (the request path reads the tenant row through it). */
const PLATFORM_POOL_SIZE = 8;

/**
 * The platform database of the adapter, created lazily from `DATABASE_URL_PLATFORM` (the
 * `churchy_platform` role; refuses the app role's own URL). The adapter base checks the role once.
 */
export function platformDb(): Db {
  const global = globalThis as GlobalWithDb;
  global[PLATFORM_DB_KEY] ??= createDb(
    createPlatformPool(platformDatabaseUrl(), PLATFORM_POOL_SIZE),
  );
  return global[PLATFORM_DB_KEY];
}

/** Registers the `db` factories of every module in `DB_MODULES`. */
export function registerDbAdapter(
  source: DbSource = appDb,
  platform: DbSource | undefined = platformDb,
  env: NodeJS.ProcessEnv = process.env,
  /** `members.invite` for an unknown address needs one (Supabase Auth admin, D-04). */
  provisionUser?: UserProvisioner,
): void {
  for (const module of PLATFORM_DB_MODULES) {
    if (selectAdapter(module, env) === "db" && (env[PLATFORM_URL_ENV] ?? "").trim() === "") {
      throw new Error(
        `DATA_ADAPTER_${module.toUpperCase()}=db needs ${PLATFORM_URL_ENV} (role churchy_platform): ` +
          "plans, subscriptions, the tenant row, user profiles, notification preferences and diocesan organizations are platform tables",
      );
    }
  }
  registerAdapter("db", dbRepositoryFactories(source, { platform, provisionUser }));
}
