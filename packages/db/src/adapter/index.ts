/**
 * DB adapter (D-90 [BE], SDD §4.4): one repository per module, all built on the adapter base.
 * Modules are added slice by slice (S1–S7, `docs/runbooks/switch-module-to-db.md`); a module
 * listed in `DB_MODULES` must pass its contract suite against Postgres
 * (`src/db.contract.test.ts`).
 */
import type { DataModule, RepositoryFactories, Repositories } from "@churchy/contracts";
import { dbAbsences } from "./absences";
import { dbAnnouncements } from "./announcements";
import { dbAssignments } from "./assignments";
import { dbAttachments } from "./attachments";
import { createDbAdapterBase, type DbAdapterOptions, type DbSource } from "./base";
import { dbBilling } from "./billing";
import { dbBoard } from "./board";
import { dbBookings } from "./bookings";
import { dbDocuments } from "./documents";
import { dbJobMarkers } from "./job-markers";
import { dbLocations } from "./locations";
import { dbMembers } from "./members";
import { dbPeople } from "./people";
import { createPlatformAdapterBase, type DbDeps } from "./platform-base";
import { dbRequests } from "./requests";
import { dbRooms } from "./rooms";
import { dbTeams } from "./teams";
import { dbContact } from "./contact";
import { dbEvents } from "./events";
import { dbHr } from "./hr";
import { dbMedia } from "./media";
import { dbNews } from "./news";
import { dbNotifications } from "./notifications";
import { dbOutbox } from "./outbox";
import { dbOrganizations } from "./organizations";
import { dbPages } from "./pages";
import { dbSchedule } from "./schedule";
import { dbServicePlans } from "./service-plans";
import { dbSongs } from "./songs";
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
  // S3 pastoral requests (D-28, D-29): sensitive fields encrypted (D-30), reads access-logged.
  requests: ({ base, encryptor }) => dbRequests(base, encryptor),
  tenants: dbTenants,
  billing: dbBilling,
  // S4 workspace core (D-51, D-57): people and teams, rooms and conflict-free bookings, members.
  people: ({ base }) => dbPeople(base),
  teams: ({ base }) => dbTeams(base),
  rooms: ({ base }) => dbRooms(base),
  bookings: ({ base }) => dbBookings(base),
  members: dbMembers,
  // S5 worship (D-64 … D-68) and the rest of S4: songs, attachments, plans, rota, notifications, dioceses.
  songs: ({ base }) => dbSongs(base),
  attachments: ({ base }) => dbAttachments(base),
  servicePlans: ({ base }) => dbServicePlans(base),
  assignments: ({ base }) => dbAssignments(base),
  notifications: dbNotifications,
  // Stored outgoing email/push (D-54): the notify service appends, the sending worker reads.
  outbox: ({ base }) => dbOutbox(base),
  organizations: dbOrganizations,
  // S6 HR & diocese (D-71 … D-74, D-84, D-85): tickets encrypted (D-30) and access-logged, diocesan
  // branch by RLS; absences read the working-day calendar through the platform role.
  hr: ({ base, encryptor }) => dbHr(base, encryptor),
  absences: ({ base, platform }) => dbAbsences(base, platform),
  // Internal documents library (D-79) and notice board (D-80): metadata only, tenant isolation in RLS.
  documents: ({ base }) => dbDocuments(base),
  board: ({ base }) => dbBoard(base),
  // Background-job idempotency markers (SDD §26).
  jobMarkers: ({ base }) => dbJobMarkers(base),
} satisfies DbRepositoryBuilders;

/**
 * Modules whose repositories need the platform database (`members`: profiles; `notifications`:
 * per-user preferences; `organizations`: organizations, members, deals and the organization side
 * of the parish links — all platform tables).
 */
export const PLATFORM_DB_MODULES = [
  "tenants",
  "billing",
  "members",
  "notifications",
  "organizations",
  "absences",
] as const;

/** The two adapter bases (app role, platform role) for one adapter instance. */
function createDeps(source: DbSource, options: DbAdapterOptions): DbDeps {
  return {
    base: createDbAdapterBase(source, options),
    platform: createPlatformAdapterBase(options.platform, options),
    provisionUser: options.provisionUser,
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
  type UserProvisioner,
  type PayloadEncryptor,
} from "./base";
export { DbAdapterError, mapDbError, pgErrorOf, type PgErrorLike } from "./errors";
