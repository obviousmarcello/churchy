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
 * `DATABASE_URL_PLATFORM` fails here, at start-up. The modules that store special-category or
 * personal data as ciphertext (`ENCRYPTED_DB_MODULES`: `contact`, `requests`) likewise fail at
 * start-up without `CHURCHY_MASTER_KEY` (D-30): they never fall back to plaintext.
 */
import { registerAdapter, selectAdapter } from "@churchy/contracts";
import {
  PLATFORM_DB_MODULES,
  createDbAdapterBase,
  dbRepositoryFactories,
  type DbSource,
  type PayloadEncryptor,
  type UserProvisioner,
} from "./adapter";
import { createDb, createPool, type Db } from "./client";
import {
  EnvMasterKeyProvider,
  MASTER_KEY_ENV,
  createDataEncryption,
  failClosedEncryption,
  hasMasterKey,
  type DataEncryption,
} from "./crypto";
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

/** Modules that store ciphertext and therefore need the D-30 master key (`CHURCHY_MASTER_KEY`). */
export const ENCRYPTED_DB_MODULES = ["contact", "requests", "hr"] as const;

/**
 * The D-30 encryption service of this deployment: per-tenant data keys (table `tenant_data_keys`,
 * read through the app role) wrapped by the master key from `CHURCHY_MASTER_KEY`. Without the
 * variable it returns an encryptor that fails closed on every use; a malformed key throws.
 */
export function createEnvDataEncryption(
  source: DbSource = appDb,
  env: NodeJS.ProcessEnv = process.env,
): DataEncryption {
  if (!hasMasterKey(env)) {
    return failClosedEncryption(
      `${MASTER_KEY_ENV} is not set: sensitive data cannot be encrypted or decrypted`,
    );
  }
  return createDataEncryption(createDbAdapterBase(source), new EnvMasterKeyProvider(env));
}

/** Registers the `db` factories of every module in `DB_MODULES`. */
export function registerDbAdapter(
  source: DbSource = appDb,
  platform: DbSource | undefined = platformDb,
  env: NodeJS.ProcessEnv = process.env,
  /** `members.invite` for an unknown address needs one (Supabase Auth admin, D-04). */
  provisionUser?: UserProvisioner,
  /** D-30 encryption for `contact` and `requests`; default: from `CHURCHY_MASTER_KEY`. */
  encryptor?: PayloadEncryptor,
): void {
  for (const module of PLATFORM_DB_MODULES) {
    if (selectAdapter(module, env) === "db" && (env[PLATFORM_URL_ENV] ?? "").trim() === "") {
      throw new Error(
        `DATA_ADAPTER_${module.toUpperCase()}=db needs ${PLATFORM_URL_ENV} (role churchy_platform): ` +
          "plans, subscriptions, the tenant row, user profiles, notification preferences and diocesan organizations are platform tables",
      );
    }
  }
  for (const module of ENCRYPTED_DB_MODULES) {
    if (selectAdapter(module, env) === "db" && !hasMasterKey(env)) {
      throw new Error(
        `DATA_ADAPTER_${module.toUpperCase()}=db needs ${MASTER_KEY_ENV} (D-30): the module ` +
          "stores its data encrypted and never as plaintext (openssl rand -base64 32)",
      );
    }
  }
  registerAdapter(
    "db",
    dbRepositoryFactories(source, {
      platform,
      provisionUser,
      encryptor: encryptor ?? createEnvDataEncryption(source, env),
    }),
  );
}
