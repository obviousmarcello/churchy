/**
 * Server composition root of the data-access layer (SDD §4.4) — the ONLY app file allowed to
 * import data adapters (lint rule, D-90). Importing it registers the adapters with the contracts
 * registry; everything else resolves repositories through `getRequestRepositories()`
 * (`server/repositories.ts`) or `getRepositories()`.
 *
 * Phase A: the mock adapter for all modules; Phase B: the DB adapter (`@churchy/db/register`)
 * for modules switched with `DATA_ADAPTER_<MODULE>=db`. Without demo mode one default store serves every
 * request. In demo mode (D-92) every visitor has their own demo session (`createMockSessions`,
 * D-91 AC1) named by the demo session cookie: `repositoriesFor(sessionId)` binds the repositories
 * to that session's store and `resetDemoSession()` is *Visszaállítás*.
 *
 * It also exposes, as plain data, what only the mock store knows: the demo outbox (SDD §4.4
 * *Kimenő levelek*), the demo directory (churches + diocese) and the memberships behind the demo
 * personas, from which `server/session.ts` builds the actor.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type {
  Denomination,
  ImportJob,
  Membership,
  OrgMembership,
  Repositories,
  TeamMember,
  TermForms,
} from "@churchy/contracts";
import { DATA_MODULES, adapterRegistry } from "@churchy/contracts";
import type { EmailParams, EmailTemplateKey } from "@churchy/email";
import type { MockSessions, MockStore, OutboxEntry, OutboxTemplate } from "@churchy/data-mock";
import {
  DEMO_ORG_ID,
  DEMO_TENANT_IDS,
  createDemoDatasetWithPersonas,
  createMockImportJob,
  createMockRepositories,
  createMockSessions,
  createMockStore,
  defaultDemoDataset,
  emptyDataset,
  registerMockAdapter,
} from "@churchy/data-mock";
import { createEnvDataEncryption, registerDbAdapter } from "@churchy/db/register";

type UserProvisioner = (input: { email: string; name: string }) => Promise<{ userId: string }>;
import type * as LocalMusic from "@churchy/db/local";
import type { Catalog } from "@churchy/db/local";
import { demoUuid } from "@churchy/db/seed";
import { formatPersonName } from "@churchy/hu";
import type { DemoContextOption, DemoDirectory, DemoPersonaKey } from "@/lib/demo/personas";
import type { DraftSiteContent } from "@/server/site-builder/draft-site";

const STORE_KEY = Symbol.for("churchy.data-adapters.mockStore");
const SESSIONS_KEY = Symbol.for("churchy.data-adapters.demoSessions");
type GlobalWithStores = typeof globalThis & {
  [STORE_KEY]?: MockStore;
  [SESSIONS_KEY]?: MockSessions;
};

/** Live demo sessions kept in memory; beyond this the least recently used one is dropped. */
const MAX_DEMO_SESSIONS = 100;

/** The default demo store; kept on `globalThis` so dev hot reloads keep its state. */
function defaultStore(): MockStore {
  const global = globalThis as GlobalWithStores;
  global[STORE_KEY] ??= createMockStore(defaultDemoDataset());
  return global[STORE_KEY];
}

/** Per-visitor demo sessions (demo mode), each seeded with a fresh demo dataset. */
function demoSessions(): MockSessions {
  const global = globalThis as GlobalWithStores;
  global[SESSIONS_KEY] ??= createMockSessions({
    datasetFactory: () => defaultDemoDataset(),
    maxSessions: MAX_DEMO_SESSIONS,
  });
  return global[SESSIONS_KEY];
}

/** The store of a demo session, or the default store without a session (`null`). */
function storeFor(sessionId: string | null): MockStore {
  return sessionId === null ? defaultStore() : demoSessions().get(sessionId);
}

/** The store the mock repositories are being resolved for (see `repositoriesFor`). */
const resolvingStore = new AsyncLocalStorage<MockStore>();

registerMockAdapter(() => resolvingStore.getStore() ?? defaultStore());

// Phase B (D-90 [BE]): modules with a DB adapter switch to it with `DATA_ADAPTER_<MODULE>=db`;
// the pool (role `churchy_app`, `DATABASE_URL`) is created on first use only. Every other module
// stays on the mock adapter. Selecting `db` for a module without a DB adapter fails here, at
// start-up, instead of on the first request. Runbook: docs/runbooks/switch-module-to-db.md.
//
// D-30: `contact` and `requests` store their data as ciphertext under per-tenant data keys, wrapped
// by the master key `CHURCHY_MASTER_KEY` (`openssl rand -base64 32`). Selecting either as `db`
// without the key stops the app here; with it unset nothing else is affected.
/**
 * The Supabase Auth admin provisioner, loaded on the first invitation of an unknown address (it
 * needs request-scoped modules, which start-up and tests must not import). `undefined` without
 * the project URL and the secret key, in demo mode too (the demo start-up check refuses the key).
 */
function lazyUserProvisioner(env: NodeJS.ProcessEnv = process.env): UserProvisioner | undefined {
  if ((env["SUPABASE_URL"] ?? "").trim() === "" || (env["SUPABASE_SECRET_KEY"] ?? "").trim() === "")
    return undefined;
  let provisioner: Promise<UserProvisioner | undefined> | undefined;
  return async (input) => {
    provisioner ??= import("@/server/user-provisioner").then((m) => m.createUserProvisioner(env));
    const provision = await provisioner;
    if (provision === undefined) throw new Error("User provisioning is not configured");
    return provision(input);
  };
}

// `members.invite` for an e-mail without an account creates it through Supabase Auth's admin API
// (`SUPABASE_SECRET_KEY`); without the key such an invitation fails with a configuration error.
registerDbAdapter(
  undefined,
  undefined,
  process.env,
  lazyUserProvisioner(),
  createEnvDataEncryption(),
);
adapterRegistry.assertAvailable();

/**
 * Repositories bound to a demo session's store (`null`: the default store). Modules are resolved
 * lazily with the adapter selected per module, exactly like `getRepositories()`.
 */
export function repositoriesFor(sessionId: string | null): Repositories {
  return repositoriesForStore(storeFor(sessionId));
}

function repositoriesForStore(store: MockStore): Repositories {
  const cache = new Map<string, unknown>();
  const repos = {} as Repositories;
  for (const name of DATA_MODULES) {
    Object.defineProperty(repos, name, {
      enumerable: true,
      get: () => {
        if (!cache.has(name)) {
          cache.set(
            name,
            resolvingStore.run(store, () => adapterRegistry.resolve(name)),
          );
        }
        return cache.get(name);
      },
    });
  }
  return repos;
}

/** Repositories of generated demo sites, by the (cached) content object they were built from. */
const draftSiteRepos = new WeakMap<DraftSiteContent, Repositories>();

/**
 * Repositories over the data of one generated demo site (site builder, SDD ADR-21 note): a private,
 * in-memory store holding only that site's content, the plan catalogue and
 * nothing else. No database, no tenant row, nothing persisted. The caller (`server/draft-site.ts`)
 * keeps the content object in a short-lived cache, so the store lives exactly as long.
 */
export function draftSiteRepositories(content: DraftSiteContent): Repositories {
  const known = draftSiteRepos.get(content);
  if (known) return known;
  const store = createMockStore({
    ...emptyDataset(),
    plans: defaultStore().data.plans,
    tenants: [content.tenant],
    locations: content.locations,
    schedulePeriods: content.schedulePeriods,
    serviceRules: content.serviceRules,
    announcements: content.announcements,
    posts: content.posts,
    pages: content.pages,
    media: content.media,
  });
  // Always the mock adapter, whatever DATA_ADAPTER_<MODULE> says: this data exists nowhere else.
  const repos = createMockRepositories(store);
  draftSiteRepos.set(content, repos);
  return repos;
}

/**
 * Demo time travel (D-13): pins the clock of a demo session's store (`null`: real time). The mock
 * repositories evaluate scheduled/expired visibility against it.
 */
export function setDemoSessionNow(sessionId: string, at: Date | null): void {
  storeFor(sessionId).setNowOverride(at);
}

/** The clock of a demo session's store (the demo time-travel pin, else real time). */
export function demoSessionNow(sessionId: string | null): Date {
  return storeFor(sessionId).now();
}

/** Ids of the demo churches (tenants only, not the diocese), for the demo job button. */
export function demoTenantIds(): string[] {
  return demoDirectory()
    .contexts.filter((c) => c.kind === "tenant")
    .map((c) => c.id);
}

/** *Visszaállítás*: restores a demo session's seed data, outbox and simulation switches. */
export function resetDemoSession(sessionId: string): void {
  demoSessions().reset(sessionId);
  // Only when the local music database is running (it starts on the first music request).
  if (localMusic) {
    void localMusic
      .then(({ localDatabase }) => localDatabase())
      .then((db) => db.dropSession(sessionId))
      .catch(() => {});
  }
}

// ---------------------------------------------------------------------------------------------
// Music module, local mode (docs/music-merge/PLAN.md §14): in-process Postgres + PostgREST stand-in
// ---------------------------------------------------------------------------------------------

let musicCatalog: Promise<Catalog> | undefined;
/** Loaded on first use only: the proxy imports this file too, and must not bundle PGlite. */
let localMusic: Promise<typeof LocalMusic> | undefined;
const loadLocalMusic = () => (localMusic ??= import("@churchy/db/local"));

/** The profile id of a demo user in the local music database (the seed maps fixture ids). */
export const localMusicUserId = (userId: string): string => demoUuid(userId);

/**
 * The `fetch` a supabase-js client uses for the music models when no Supabase project is
 * configured (demo, Phase A, e2e): `role` and the churchy claims as the real tenant token carries
 * them, for the demo session's own copy of the church (`sessionId`; null = shared default data).
 */
export async function localMusicFetch(
  sessionId: string | null,
  actor: { tenantId: string; userId: string },
  role: string,
): Promise<{ fetch: typeof fetch; tenantId: string }> {
  const {
    DEFAULT_SESSION,
    loadCatalog,
    localDatabase,
    localId,
    localPostgrestFetch,
    localStorageRequest,
  } = await loadLocalMusic();
  const db = await localDatabase();
  musicCatalog ??= loadCatalog(db);
  const catalog = musicCatalog;
  const tenantId = await db.tenantFor(sessionId ?? DEFAULT_SESSION, actor.tenantId);
  const fetch = localPostgrestFetch(
    {
      db,
      catalog: () => catalog,
      role,
      claims: {
        iss: "churchy",
        aud: "authenticated",
        sub: localId(actor.userId),
        tenant_id: tenantId,
        role,
      },
    },
    (request) => localStorageRequest(request),
  );
  return { fetch, tenantId };
}

/**
 * Drops a local music session's tenant copies (`localMusicFetch` with that `sessionId`); used by
 * the music test fixture (`server/music/testing/local-music.ts`). No-op before the first music use.
 */
export async function dropLocalMusicSession(sessionId: string): Promise<void> {
  if (!localMusic) return;
  const { localDatabase } = await localMusic;
  await (await localDatabase()).dropSession(sessionId);
}

/**
 * A query on the local music database as its owner (no RLS): only for the music test fixture, to
 * check what a model wrote.
 */
export async function queryLocalMusic<T>(sql: string, params: unknown[]): Promise<T[]> {
  const { localDatabase } = await loadLocalMusic();
  return (await (await localDatabase()).query(sql, params)).rows as T[];
}

/**
 * A browser request to the local Storage stand-in (the signed upload and download URLs of local
 * mode, served by `/munkater/enektar/fajl/helyi/…`): answered only with a valid one-time ticket.
 */
export async function localMusicStorageRequest(request: Request): Promise<Response> {
  const { localStorageRequest } = await loadLocalMusic();
  return localStorageRequest(request, true);
}

// ---------------------------------------------------------------------------------------------
// Demo directory & personas (D-92)
// ---------------------------------------------------------------------------------------------

interface PersonaUsers {
  directory: DemoDirectory;
  /** tenant id → persona key → user id */
  tenants: Record<string, Record<string, string>>;
  /** persona key → diocesan user id */
  org: Record<string, string>;
}

let personaUsers: PersonaUsers | undefined;

/** Ids and names are stable across seeds, so one seed build answers for every session. */
function seedPersonas(): PersonaUsers {
  if (personaUsers) return personaUsers;
  const { dataset, personas } = createDemoDatasetWithPersonas(new Date());
  const tenantIds = [
    DEMO_TENANT_IDS.catholic,
    DEMO_TENANT_IDS.reformed,
    DEMO_TENANT_IDS.baptist,
    DEMO_TENANT_IDS.munkaterOnly,
  ];
  const contexts: DemoContextOption[] = tenantIds.map((id) => {
    const tenant = dataset.tenants.find((t) => t.id === id);
    return { kind: "tenant", id, name: tenant?.name ?? id, slug: tenant?.slug ?? id };
  });
  contexts.push({
    kind: "org",
    id: DEMO_ORG_ID,
    name: dataset.organizations.find((o) => o.id === DEMO_ORG_ID)?.name ?? DEMO_ORG_ID,
  });
  personaUsers = {
    directory: { contexts, defaultTenantId: DEMO_TENANT_IDS.catholic },
    tenants: personas.tenants,
    org: personas.org,
  };
  return personaUsers;
}

/** The 3 demo churches and the diocese, in switcher order (default: the Catholic parish). */
export function demoDirectory(): DemoDirectory {
  return seedPersonas().directory;
}

/** What the demo data says about a persona's user in one church: membership and scopes. */
export interface DemoTenantIdentity {
  kind: "tenant";
  tenantId: string;
  userId: string;
  personId: string | null;
  membership: Membership;
  /** The person's team memberships (`team_members`). */
  teamMembers: TeamMember[];
  /** People whose `staff_profiles.manager_person_id` is this person. */
  directReportPersonIds: string[];
  /** The tenant's HR categories (to split the membership's category scope). */
  hrCategories: { id: string; confidential: boolean }[];
}

/** What the demo data says about a diocesan persona: org membership and parish links. */
export interface DemoOrgIdentity {
  kind: "org";
  orgId: string;
  userId: string;
  membership: OrgMembership;
  links: { tenantId: string; status: "requested" | "active" | "revoked"; categoryKeys: string[] }[];
}

export type DemoIdentity = DemoTenantIdentity | DemoOrgIdentity;

/**
 * One link per parish: the live one, or — for a revoked parish — the latest. A re-linked parish
 * has a revoked row before its current one, and the policy must not see the stale row first.
 */
function currentLinks<T extends { orgId: string; tenantId: string; status: string }>(
  links: readonly T[],
  orgId: string,
): T[] {
  const own = links.filter((l) => l.orgId === orgId);
  return [...new Set(own.map((l) => l.tenantId))].flatMap((tenantId) => {
    const rows = own.filter((l) => l.tenantId === tenantId);
    const row = rows.findLast((l) => l.status !== "revoked") ?? rows.at(-1);
    return row === undefined ? [] : [row];
  });
}

/**
 * The memberships behind `persona` in the given context, read from the visitor's demo session
 * (so a role change made in the demo shows up on the next request). `null` for the visitor
 * persona or when the persona has no active membership there.
 */
export function demoIdentity(
  sessionId: string | null,
  persona: DemoPersonaKey,
  contextId: string,
): DemoIdentity | null {
  const users = seedPersonas();
  const { data } = storeFor(sessionId);

  if (contextId === DEMO_ORG_ID) {
    const userId = users.org[persona];
    const membership = userId
      ? data.orgMemberships.find((m) => m.orgId === contextId && m.userId === userId)
      : undefined;
    if (!userId || !membership) return null;
    return {
      kind: "org",
      orgId: contextId,
      userId,
      membership,
      links: currentLinks(data.orgLinks, contextId).map((l) => ({
        tenantId: l.tenantId,
        status: l.status,
        categoryKeys: data.orgDelegations
          .filter((d) => d.orgId === contextId && d.tenantId === l.tenantId)
          .map((d) => d.hrCategoryKey),
      })),
    };
  }

  const userId = users.tenants[contextId]?.[persona];
  const membership = userId
    ? data.memberships.find((m) => m.tenantId === contextId && m.userId === userId && m.active)
    : undefined;
  if (!userId || !membership) return null;
  const personId =
    data.people.find((p) => p.tenantId === contextId && p.userId === userId)?.id ?? null;
  return {
    kind: "tenant",
    tenantId: contextId,
    userId,
    personId,
    membership,
    teamMembers:
      personId === null
        ? []
        : data.teamMembers.filter((m) => m.tenantId === contextId && m.personId === personId),
    directReportPersonIds:
      personId === null
        ? []
        : data.staffProfiles
            .filter((s) => s.tenantId === contextId && s.managerPersonId === personId)
            .map((s) => s.personId),
    hrCategories: data.hrCategories
      .filter((c) => c.tenantId === contextId)
      .map((c) => ({ id: c.id, confidential: c.confidential })),
  };
}

// ---------------------------------------------------------------------------------------------
// Outbox (demo mode: nothing is sent, everything that would be sent is listed)
// ---------------------------------------------------------------------------------------------

/** Compile-time guard: the email package must render exactly the templates the mock emits. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const outboxTemplatesAreRenderable: Same<OutboxTemplate, EmailTemplateKey> = true;
void outboxTemplatesAreRenderable;

export type OutboxRecipientView =
  | { kind: "person" | "user"; id: string; name: string | null }
  | { kind: "persona"; persona: string };

export interface OutboxTenantView {
  id: string;
  name: string;
  denomination: Denomination;
  terminology: Record<string, TermForms>;
}

/** One message the demo would have sent, with its recipient and tenant resolved for display. */
export interface OutboxMessage {
  id: string;
  /** ISO instant. */
  at: string;
  channel: "email" | "push";
  template: EmailTemplateKey;
  recipient: OutboxRecipientView;
  /** Null for organization-level messages or when the tenant is not in the demo data. */
  tenant: OutboxTenantView | null;
  params: EmailParams;
}

function recipientView(store: MockStore, recipient: OutboxEntry["recipient"]): OutboxRecipientView {
  if (recipient.kind === "persona") return { kind: "persona", persona: recipient.persona };
  if (recipient.kind === "person") {
    const person = store.data.people.find((p) => p.id === recipient.personId);
    return {
      kind: "person",
      id: recipient.personId,
      name: person
        ? formatPersonName({
            familyName: person.familyName,
            givenName: person.givenName,
            prefix: person.prefix ?? undefined,
            suffix: person.suffix ?? undefined,
          })
        : null,
    };
  }
  const user = store.data.users.find((u) => u.id === recipient.userId);
  return { kind: "user", id: recipient.userId, name: user?.name ?? null };
}

function tenantView(store: MockStore, tenantId: string | null): OutboxTenantView | null {
  const tenant = tenantId ? store.data.tenants.find((t) => t.id === tenantId) : undefined;
  return tenant
    ? {
        id: tenant.id,
        name: tenant.name,
        denomination: tenant.denomination,
        terminology: tenant.siteConfig.terminology ?? {},
      }
    : null;
}

/** Everything in a demo session's outbox (`null`: the default store), oldest first. */
export function listOutbox(sessionId: string | null = null): OutboxMessage[] {
  const store = storeFor(sessionId);
  return store.listOutbox().map((entry) => ({
    id: entry.id,
    at: entry.at,
    channel: entry.channel,
    template: entry.template,
    recipient: recipientView(store, entry.recipient),
    tenant: tenantView(store, entry.tenantId),
    params: entry.params,
  }));
}

/**
 * Appends a music notification to the outbox of a demo session (`null`: the default store): nothing
 * is sent in Phase A, the outbox viewer renders it. `profileId` is the music profile id of the
 * recipient; in the demo it is the hash of the store's user id (`localMusicUserId`), so the user is
 * found by it, and in a real deployment it is the user id itself.
 */
export function appendMusicOutbox(
  sessionId: string | null,
  entry: {
    tenantId: string;
    profileId: string;
    channel: "email" | "push";
    template: "music.eventAdded" | "music.eventReminder" | "music.setlist";
    params: Record<string, string | number | boolean | null>;
  },
): void {
  const store = storeFor(sessionId);
  const user = store.data.users.find((u) => localMusicUserId(u.id) === entry.profileId);
  store.appendOutbox({
    channel: entry.channel,
    template: entry.template,
    recipient: { kind: "user", userId: user?.id ?? entry.profileId },
    tenantId: entry.tenantId,
    params: entry.params,
  });
}

/** Empties a demo session's outbox (`null`: the default store) — *Kiürítés*. */
export function clearOutbox(sessionId: string | null = null): void {
  storeFor(sessionId).clearOutbox();
}

/**
 * The first-setup import job (D-34). Phase A: the scripted mock, which accepts any address and
 * never touches the network. A real importer implements `ImportJob` and is returned here instead
 * (the only place that knows which one runs).
 */
export function getImportJob(options: { stageDelayMs?: number } = {}): ImportJob {
  return createMockImportJob(options);
}
