/**
 * DB adapter (D-90 [BE], SDD §4.4): one repository per module, all built on the adapter base.
 * Modules are added slice by slice (S1–S7, `docs/runbooks/switch-module-to-db.md`); a module
 * listed in `DB_MODULES` must pass its contract suite against Postgres
 * (`src/db.contract.test.ts`).
 */
import type { DataModule, RepositoryFactories, Repositories } from "@churchy/contracts";
import { dbAnnouncements } from "./announcements";
import { createDbAdapterBase, type DbAdapterOptions, type DbSource } from "./base";
import { dbBilling } from "./billing";
import { dbContact } from "./contact";
import { dbEvents } from "./events";
import { dbLocations } from "./locations";
import { dbMedia } from "./media";
import { dbNews } from "./news";
import { dbPages } from "./pages";
import { createPlatformAdapterBase, type DbDeps } from "./platform-base";
import { dbSchedule } from "./schedule";
import { dbTenants } from "./tenants";

type DbRepositoryBuilders = { [M in DataModule]?: (deps: DbDeps) => Repositories[M] };

/**
 * `base` is the `churchy_app` connection (tenant tables); `platform` the `churchy_platform` one
 * (platform tables, `DATABASE_URL_PLATFORM`) — only `tenants` and `billing` use it.
 */
const BUILDERS = {
  locations: ({ base }) => dbLocations(base),
  announcements: ({ base }) => dbAnnouncements(base),
  schedule: ({ base }) => dbSchedule(base),
  news: ({ base }) => dbNews(base),
  events: ({ base }) => dbEvents(base),
  pages: ({ base }) => dbPages(base),
  media: ({ base }) => dbMedia(base),
  contact: ({ base, encryptor }) => dbContact(base, encryptor),
  tenants: dbTenants,
  billing: dbBilling,
} satisfies DbRepositoryBuilders;

/** Modules whose repositories need the platform database. */
export const PLATFORM_DB_MODULES = ["tenants", "billing"] as const;

/** The two adapter bases (app role, platform role) for one adapter instance. */
function createDeps(source: DbSource, options: DbAdapterOptions): DbDeps {
  return {
    base: createDbAdapterBase(source, options),
    platform: createPlatformAdapterBase(options.platform, options),
    ...(options.encryptor === undefined ? {} : { encryptor: options.encryptor }),
  };
}

export type DbModule = keyof typeof BUILDERS;
type DbModuleBuilder = (deps: DbDeps) => unknown;

/** Modules that have a DB adapter (and therefore run their contract suite against Postgres). */
export const DB_MODULES = Object.keys(BUILDERS) as DbModule[];

/** Repositories of every module with a DB adapter, sharing one adapter base. */
export function createDbRepositories(
  source: DbSource,
  options: DbAdapterOptions = {},
): Pick<Repositories, DbModule> {
  const deps = createDeps(source, options);
  const build = (module: DbModule) => (BUILDERS[module] as DbModuleBuilder)(deps);
  return Object.fromEntries(DB_MODULES.map((m) => [m, build(m)])) as Pick<Repositories, DbModule>;
}

/** Registry factories (`registerAdapter("db", …)`), one per module in `DB_MODULES`. */
export function dbRepositoryFactories(
  source: DbSource,
  options: DbAdapterOptions = {},
): RepositoryFactories {
  const deps = createDeps(source, options);
  const factories: Record<string, () => unknown> = {};
  for (const module of DB_MODULES) {
    const build = BUILDERS[module] as DbModuleBuilder;
    factories[module] = () => build(deps);
  }
  return factories as RepositoryFactories;
}

export { assertPlatformRoleOf, type DbDeps } from "./platform-base";
export {
  UnsafeDatabaseRoleError,
  asUuid,
  assertAppRole,
  createDbAdapterBase,
  expectRow,
  isoInstant,
  isoInstantOrNull,
  requireUuid,
  type DbAdapterBase,
  type DbAdapterOptions,
  type DbSource,
  type PayloadEncryptor,
} from "./base";
export { DbAdapterError, mapDbError, pgErrorOf, type PgErrorLike } from "./errors";
