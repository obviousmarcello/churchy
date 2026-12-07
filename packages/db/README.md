# @churchy/db

Drizzle schema, versioned SQL migrations and the demo seed (D-02, SDD §8.2, §19, §21–§26).
Database: **Supabase Postgres 17** (SDD §3). The DB adapter base and the first DB repositories are
D-90 [BE] (see [DB adapter](#db-adapter-d-90-be)); further modules follow in S2–S7.

```bash
pnpm --filter @churchy/db db:generate      # drizzle-kit: diff src/schema → migrations/NNNN_*.sql (no DB)
pnpm --filter @churchy/db db:check         # drizzle-kit consistency check of migrations/meta
pnpm --filter @churchy/db db up            # apply pending migrations   (DATABASE_URL from env)
pnpm --filter @churchy/db db down [n]      # revert the newest n migrations (default 1)
pnpm --filter @churchy/db db reset         # revert all
pnpm --filter @churchy/db db status
pnpm --filter @churchy/db db auth-stub     # plain Postgres only: minimal auth.users (never on Supabase)
pnpm --filter @churchy/db db seed          # D-91 demo fixtures (refused when APP_ENV=production)
TEST_DATABASE_URL=… pnpm --filter @churchy/db test   # + integration tests on a DISPOSABLE database
TEST_DATABASE_URL=… pnpm test:isolation              # D-03 RLS catalog check + tenant isolation suite
DATABASE_URL=… pnpm test:contract                    # D-90 contract suites: mock + DB adapter (DISPOSABLE db)
```

## Migrations

| File                       | Source                    | Content                                                                                             |
| -------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------- |
| `0000_extensions.sql`      | hand-written (`--custom`) | `unaccent`, `btree_gist` (schema `extensions`), checks for `hu-HU-x-icu` + `hungarian`, SQL helpers |
| `0001_schema.sql`          | `drizzle-kit generate`    | enums, 59 tables, indexes, checks, FKs, `ENABLE ROW LEVEL SECURITY`                                 |
| `0002_constraints.sql`     | hand-written (`--custom`) | `bookings_no_overlap` exclusion constraint, `profiles.id → auth.users(id)`                          |
| `0003_rls.sql`             | hand-written (`--custom`) | role `churchy_app`, `app.current_tenant_id()`, FORCE RLS, per-table policies + grants (D-03)        |
| `0004_tenant_claim.sql`    | hand-written (`--custom`) | `app.current_tenant_id()` also reads the `tenant_id` claim of `churchy` JWTs (music, ADR-20)        |
| `0005_music_functions.sql` | hand-written (`--custom`) | pg_trgm, `simple_unaccent`, helper functions of the music tables' generated columns/CHECKs          |
| `0006_music_schema.sql`    | `drizzle-kit generate`    | music tables (`src/schema/music.ts`); replaces Churchy's `songs` / `arrangements`                   |
| `0007_music_rls.sql`       | hand-written (`--custom`) | role `churchy_music`, RLS + grants of the music tables, SET NULL (col) FKs, partial/deferrable keys |
| `0025`–`0027`              | hand-written + generated  | platform role (0025, 0026), site builder drafts + fresh-tenant seeding grants (0027, SDD ADR-21)    |
| `0030`                     | hand-written (`--custom`) | platform role: declared-context UPDATE of `tenants` and billing rows (church settings, plan, tier)  |
| `down/<tag>.sql`           | hand-written              | Drizzle has no down migrations; `db down` runs these and removes the journal row                    |

Change the schema in `src/schema/*.ts`, run `db:generate`, commit the SQL **and** add the matching
`down/<tag>.sql`. CI (job _Database_) fails on drift, runs `up → down → up`, the live schema checks
and the seed against `postgres:17`.

## Conventions

- **Tenancy (SDD §4.2).** Every tenant-owned table has `tenant_id uuid not null` (FK → `tenants`,
  cascade) and an index on it; `src/table-scopes.ts` classifies every table (`tenant`, `catalog`,
  `platform`) and the schema check fails on an unclassified table. References between tenant tables
  are composite FKs `(tenant_id, x_id) → parent(tenant_id, id)`, so a row can never point at another
  tenant's row.
- **RLS (D-03).** See [Row-level security](#row-level-security-d-03) below.
- **Context.** `withContext(db, ctx, fn)` opens a transaction and sets `app.tenant_id` / `app.org_id`
  with `set_config(…, true)` (transaction-local, safe behind the Supabase transaction pooler). A ctx
  never carries both.
- **Auth.** Supabase Auth owns `auth.users` (credentials, MFA, sessions). The app's `profiles` row is
  keyed on the auth user id (FK, cascade). `memberships`, `org_memberships`, `notifications` etc.
  reference `profiles`.
- **Hungarian.** Name/title columns use `text COLLATE "hu-HU-x-icu"`. `posts.search` and
  `songs.search` are generated `tsvector`s built with `public.hu_tsvector()` (= `to_tsvector('hungarian',
unaccent(…))` through an IMMUTABLE wrapper); query with `search @@ public.hu_tsquery('ujev')`.
- **Encryption.** Special-category content exists only as `*_enc bytea` (pastoral requests, HR
  tickets/messages/approval comments). Encryption itself is D-30.
- **Casing.** Drizzle keys are camelCase, columns snake_case (`casing: "snake_case"`).

## Row-level security (D-03)

SDD §4.2, §25.7. Migration `0003_rls.sql`, checked by `src/rls.ts` and `src/isolation.db.test.ts`.

**Roles.**

| Role                                         | Used by                                                              | RLS                                                                                                                                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| migration role (Supabase `postgres`, CI su.) | `db up/down/seed`; owns all tables                                   | bypasses (superuser / BYPASSRLS) — never used by the app                                                                                                                                         |
| `churchy_app`                                | the app (Drizzle, `DATABASE_URL`)                                    | **subject to every policy**: no SUPERUSER, no BYPASSRLS, not the owner, NOINHERIT                                                                                                                |
| `churchy_music`                              | music module via PostgREST (JWT)                                     | subject to the policies of `MUSIC_TABLES` only; no grant on any other table (`0007_music_rls`)                                                                                                   |
| `churchy_platform`                           | platform DB (`apps/web/server/platform-db`, `DATABASE_URL_PLATFORM`) | no SUPERUSER, no BYPASSRLS, NOINHERIT, not the owner; reads platform tables + host-lookup columns of `domains`, **INSERT-only** church bootstrap, never reads church data (`0025_platform_role`) |
| `anon`, `authenticated` (Supabase PostgREST) | nothing — Churchy uses no PostgREST                                  | all grants on `public` and their default privileges revoked; no policy names them                                                                                                                |

The migration creates `churchy_app` as **NOLOGIN**. To let the app connect, an operator runs
`ALTER ROLE churchy_app LOGIN PASSWORD '…'` out-of-band (Supabase SQL editor / secrets manager) and
puts the resulting URL into the deployment's `DATABASE_URL`. The password is never in git, a
migration or a log. The migration role's URL is only used for migrations and the seed.

**Platform role (`0025_platform_role`, narrowed by `0026_platform_role_narrow`: no billing_accounts/subscriptions access).** Host → tenant resolution, profile bootstrap, plan
lookups and church creation have no tenant context, so they use `churchy_platform` (NOLOGIN, NOINHERIT,
NOBYPASSRLS). The owner creates a login role out-of-band (`churchy_platform_login`, see
`docs/runbooks/supabase-dev-setup.md`). The exact grants are `PLATFORM_ROLE_ACCESS` in
`src/table-scopes.ts`; `rlsViolations()` fails when the live grants or policies differ:

| Table                                                | Grant                                                                     | Policy (all `TO churchy_platform`, PERMISSIVE)                                                                                                   |
| ---------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `plans`, `organizations`, `org_memberships`, `deals` | SELECT                                                                    | `platform_read`                                                                                                                                  |
| `tenants`, `profiles`, `subscriptions`               | SELECT, INSERT                                                            | `platform_read`; `platform_insert` (tenants: free plan, active, no workspace/organization, not launched; subscriptions: free plan, fresh tenant) |
| `billing_accounts`, `audit_log`                      | INSERT                                                                    | `platform_insert` (billing: tenant owner, fresh tenant)                                                                                          |
| `memberships`, `people`                              | INSERT                                                                    | `platform_insert` (role `owner` / linked person; **fresh tenant only**: not launched, created < 10 min ago)                                      |
| `domains`                                            | SELECT of `tenant_id, hostname, is_primary, verified_at, tls_status` only | `platform_host_lookup`                                                                                                                           |

**Declared-context writes (`0030_platform_tenant_billing`).** The DB adapter's `tenants` and `billing`
repositories (below) serve platform tables, so they run on this role too. It may therefore UPDATE
`tenants` (columns `name`, `denomination`, `status`, `site_config`, `plan_key`, `ws_tier`,
`launched_at`, `updated_at`; never `slug`, `organization_id`, `id`), and read/insert/update the
billing rows of `billing_accounts` (no `barion_token_ref`), `subscriptions` and `invoices` (read only).
Every one of these policies is keyed on the context the adapter base sets from the Ctx
(`app.tenant_id` / `app.org_id`, through `app.current_tenant_id()` — the role has EXECUTE on that one
reader): a statement without a context touches 0 rows, a context names one church or organization,
and both settings together raise. `PLATFORM_ROLE_ACCESS` records the column lists and
`bound: [...]`; `rlsViolations()` fails when a bound policy is `true`.

No DELETE, TRUNCATE, REFERENCES or TRIGGER anywhere, no SELECT on any other tenant or
catalog table, no `SECURITY DEFINER` function. Host lookup uses a column grant plus a policy on
`domains` rather than a view: a view would run with its owner's rights (the migration role bypasses
RLS), the catalog check could not see what it exposes, and the isolation suite verifies columns
and policies directly.

**Policies.** RLS is enabled **and forced** on every `public` table.

| Scope (`table-scopes.ts`) | Grant to `churchy_app`         | Policies                                                                                                 |
| ------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `tenant`                  | SELECT, INSERT, UPDATE, DELETE | `tenant_isolation` FOR ALL: `USING` + `WITH CHECK` `tenant_id = (SELECT app.current_tenant_id())`        |
| `catalog`                 | SELECT, INSERT, UPDATE, DELETE | `tenant_isolation` as above + `catalog_read` FOR SELECT: platform rows, **only inside a tenant context** |
| `platform`                | none                           | none for `churchy_app` — denied by default; `churchy_platform` has its own narrow policies (above)       |

`app.current_tenant_id()` returns `app.tenant_id` as uuid, `NULL` without a context (⇒ 0 rows,
writes rejected) and **raises** (`42501`) when `app.tenant_id` and `app.org_id` are both set.
`churchy_app` also has `USAGE` on schema `extensions` (the generated search columns call
`unaccent`).

**HR tables** (`HR_TABLES`) have the same `tenant_isolation` policy. The diocesan `app.org_id`
branch (SDD §25.7) is added in **D-84** as a separate permissive policy on these tables only; until
then a diocesan (org-only) session reads 0 rows everywhere. The RLS check allows extra policies on
`HR_TABLES` only.

**Adding a table.** Classify it in `src/table-scopes.ts`; for a tenant/catalog table add, in the
same migration, `ALTER TABLE … FORCE ROW LEVEL SECURITY`, the grant and the canonical
`tenant_isolation` policy (copy from `0003_rls.sql`), and their reverse in `down/<tag>.sql`. The
suite then covers it automatically; it fails when the table is unclassified, not forced, lacks the
policy, has a non-canonical one, has rows for fewer than two test tenants (add fixtures in
`supplementFixtures()`), or grants anything to `anon` / `authenticated` / `PUBLIC`.

**Isolation suite** (`pnpm test:isolation`, also part of the CI _Database_ job). Seeds the demo
tenants and, connected as `churchy_app`, checks for **every** tenant and catalog table: cross-tenant
SELECT returns 0 rows, INSERT for another tenant and moving a row to another tenant are rejected by
RLS, UPDATE/DELETE of the other tenant's rows affect 0 rows (with positive controls on the own
rows); no context and org-only contexts read 0 rows; both settings together raise; platform tables
and the PostgREST roles get `permission denied`; the catalog check (`rlsViolations`) is empty and
reports fixture tables without a (canonical) policy.

**Object storage.** Keys are `t/<tenant_id>/…`: build them with `tenantStorageKey(ctx, …)` and
check every incoming key with `assertTenantStorageKey(ctx, key)` (rejects other tenants, missing
prefix, `..`, empty segments, `\`, `%`, control characters, org/platform contexts).

## DB adapter (D-90 [BE])

SDD §4.4. `src/adapter/` implements the contract repositories (`@churchy/contracts`) on Postgres.
Switching a further module: [`docs/runbooks/switch-module-to-db.md`](../../docs/runbooks/switch-module-to-db.md).

| Module          | Repository        | Since |
| --------------- | ----------------- | ----- |
| `locations`     | `dbLocations`     | D-90  |
| `announcements` | `dbAnnouncements` | D-90  |
| `schedule`      | `dbSchedule`      | S2    |
| `news`          | `dbNews`          | S2    |
| `events`        | `dbEvents`        | S2    |
| `pages`         | `dbPages`         | S2    |
| `media`         | `dbMedia`         | S2    |
| `contact`       | `dbContact`       | S2    |
| `requests`      | `dbRequests`      | S3    |
| `tenants`       | `dbTenants`       | S2/S7 |
| `billing`       | `dbBilling`       | S2/S7 |
| `people`        | `dbPeople`        | S4    |
| `teams`         | `dbTeams`         | S4    |
| `rooms`         | `dbRooms`         | S4    |
| `bookings`      | `dbBookings`      | S4    |
| `members`       | `dbMembers`       | S4    |
| `songs`         | `dbSongs`         | S5    |
| `attachments`   | `dbAttachments`   | S5    |
| `servicePlans`  | `dbServicePlans`  | S5    |
| `assignments`   | `dbAssignments`   | S5    |
| `notifications` | `dbNotifications` | S4    |
| `organizations` | `dbOrganizations` | S4/S7 |
| `hr`            | `dbHr`            | S6    |
| `absences`      | `dbAbsences`      | S6    |
| `documents`     | `dbDocuments`     | S6    |
| `board`         | `dbBoard`         | S6    |

**S2 website content** (migration `0033_site_content_be`). Notes on the schema ↔ contract mapping:

- `news` / `pages`: public reads use the SQL form of `isPubliclyVisible` (published,
  `published_at <= now()`, posts also not expired); `publishing.ts` is the shared publish /
  unpublish / delete. Deleting a page with sub-pages and a media item that is still a cover, PDF or
  photo are `CONFLICT` (the composite FKs stay `no action`); a page cannot become its own ancestor.
- `schedule`: `time` columns are mapped to `HH:mm`. `replaceRules` keeps a rule whose weekday,
  nth week, time and service type are unchanged (so its exceptions and occurrences survive a grid
  save) and replaces the rest. 0033 makes `service_exceptions.rule_id` `ON DELETE CASCADE` and
  `service_occurrences.rule_id` / `exception_id` `ON DELETE SET NULL (column)`: deleting a rule
  removes its exceptions but never a materialized occurrence.
- `events`: shares the table with the music module; an upsert never touches the music columns
  (`setlist_id`, areas, templates, themes) or `calendars.is_music`. Deleting a calendar that still
  has events is `CONFLICT`; deleting a series deletes its overrides (FK cascade).
- `media`: metadata only, the file stays in object storage. `uploaded_by` is the ctx user.
- `contact` (D-12): the form stores the visitor's message (personal data) in `contact_messages`
  **only as ciphertext** (`payload_enc`, `DbAdapterOptions.encryptor`, D-30) for the job worker that
  e-mails it to the office; nothing reads it back through a repository. The reference
  `KAP-<year>-<serial>` comes from the per-church, per-year counter `contact_sequences`. Without an
  encryptor `submit` throws instead of storing plaintext. `DATA_ADAPTER_CONTACT=db` needs
  `CHURCHY_MASTER_KEY` (see _Encryption and access log_ below) and the worker that delivers and
  purges `contact_messages` (not built yet: until then messages are queued, never e-mailed).

**S1 D-30 + S3 pastoral requests** (migration `0035_security_core`).

_Encryption_ (`src/crypto`, SDD §8.3): envelope encryption, AES-256-GCM. Every church has its own
random data key per version (`tenant_data_keys`, wrapped by the master key, `kek_id` names which).
Ciphertext = `0x01 | key version | iv | data | tag`; the authenticated data binds it to the tenant
id, so a value copied to another church's row fails to decrypt. The master key comes from a
`MasterKeyProvider` (`EnvMasterKeyProvider`: `CHURCHY_MASTER_KEY`, base64 of 32 bytes, generate with
`openssl rand -base64 32`; `CHURCHY_MASTER_KEY_PREVIOUS` lists older keys during a rotation); a KMS
or Vault transit provider implements the same interface. `createDataEncryption(base, provider)` is
the one implementation behind `DbAdapterOptions.encryptor` (`PayloadEncryptor`: `encrypt` +
`decrypt`), the demo seed (`SeedOptions.encryptionFor`, used by `db seed` when the key is set) and
the key tools (`db keys status|rotate|rewrap`). Without the key, `registerDbAdapter` stops the app
for `DATA_ADAPTER_CONTACT|REQUESTS=db`, and the encryptor fails closed on every use. Errors and
logs never carry key material or plaintext. Rotation: `docs/runbooks/encryption-key-rotation.md`.

_Access log_ (`access_log`, NFR-17): one append-only row (the app role holds SELECT + INSERT only)
per request that a staff member reads or changes through `requests` (`read`, `list`, `status`,
`assign`, `note`), written in the same transaction as the read; the purge writes its count only.
Ids and facts, never content. Entries outlive the request.

- `requests`: `data_enc` / `notes_enc` hold the JSON of the submitted data and the notes. Decryption
  happens in the repository after the policy check (anonymous, other church, diocese: empty before
  any query) and after the transaction that read and logged the rows (the key service uses its own
  connection). Reference numbers (`KER-2026-0042`) come from `request_sequences` (per church,
  prefix and year; gapless across purges). `deleteForm` with requests is `CONFLICT`; `assign`
  needs a membership of the church; `addNote` is a compare-and-set on the previous ciphertext.
  The office/requester e-mails (D-29 AC2/AC3), PDF export and the daily purge job are not part of
  the repository.

**Worship (S5: `songs`, `attachments`, `servicePlans`, `assignments`) and `notifications`, `organizations`.**

- `songs`: `songs` / `arrangements` are the music module's tables (ADR-20; same CHECKs and
  `tenant_isolation`); key, tempo, time signature and duration are generated columns. One default
  arrangement per song (the new default replaces the old one). Hymnals are a catalog table
  (`tenant_id` null = platform names, read-only); `song_hymnal_refs` has no tenant FK to `hymnals`,
  so the adapter checks that every referenced hymnal is visible. A song or arrangement that a plan
  item or setlist uses cannot be deleted (`CONFLICT`).
- `attachments`: metadata only (`media_id` or `url`), versions per `(owner, label)` numbered under an
  advisory lock; the polymorphic owner has no FK, so the adapter checks it on create and the owners'
  repositories delete their attachments. **No file is served by this module**: signed URLs (5 min,
  audited, never public: D-65 AC4, S5 exit criterion) need the storage layer, which is not built.
- `servicePlans`: a `locked` plan is read-only (`CONFLICT`); `approved` stores the approver and a
  snapshot of the items; `setItems` keeps the id (and comments) of items named in the input.
  Deleting a plan keeps its rota entries (`plan_id` null). Presets (`plan_templates.tenant_id` null)
  are read-only. Not here: the outbox notifications of the mock, the batched change summary and the
  auto-lock job (D-68).
- `assignments`: every status change locks the row, so of two concurrent answers or swap
  acceptances one wins and the other gets `CONFLICT` (D-67 AC3, tested). Not here: signed one-tap
  links, reminders, ranking (`packages/worship`).
- `notifications`: `notifications` (tenant table, scoped to the actor's user) on `churchy_app`;
  `notification_prefs` is a per-user platform table, so preferences go through the platform role
  (`DATABASE_URL_PLATFORM` needed) with a policy that admits only users who are members of the
  declared church (0036). Delivery is `packages/notify` / the worker.
- `organizations`: platform role for `organizations`, `org_memberships`, `deals`, `tenants` and the
  organization's side of `org_links` / `org_delegations`; `churchy_app` for the parish's side
  (approve/revoke/request a link, set delegations). 0036 keys every organization-side policy on
  `app.org_id` (delegations only of actively linked parishes); creating organizations and deals is
  admitted for the platform ctx only. The parish overview returns name, slug, launched and link
  status only.

**HR & diocese (S6: `hr`, `absences`; migration `0037_hr_diocesan_branch`).** Security-sensitive: label
the PR `security-review`.

- `hr`: subject, form data, handover, message bodies and approval comments exist only as ciphertext
  under the **parish's** data key (`subject_enc` / `data_enc` / `handover_enc` / `body_enc` /
  `comment_enc`; JSON for `data` and the handover); without `CHURCHY_MASTER_KEY` the module fails
  closed (`DATA_ADAPTER_HR=db` stops start-up). Every read and change of a ticket is one `access_log`
  row (`entity = hr_ticket`; actions `read`, `list`, `messages`, `approvals`, `create`, `update`,
  `message`, `approval`, `handover`, `code`, `anonymous_read`, `anonymous_reply`, `purge`), in the same
  transaction as the read. References `HR-2026-0042` come from `request_sequences` (prefix `HR`).
  A category that becomes confidential also closes its existing tickets; a changed category key is
  copied onto its tickets (the delegation key is denormalized).
- Anonymous tickets store no requester and no author; the one-time code is shown once and only its
  scrypt hash + salt is kept (`hr_anonymous_codes`, no diocesan branch). A wrong code and an unknown
  reference give the same answer and the same work. Rate limiting belongs to the public endpoint.
- **Diocesan branch (D-84, SDD §25.7).** Separate `org_*` policies on `hr_categories` (SELECT),
  `hr_tickets` (SELECT, UPDATE), `hr_ticket_messages` / `hr_approvals` (SELECT, INSERT: they follow
  their ticket) and `absences` (SELECT), keyed on `app.current_org_id()` (raises when a tenant is
  declared too): ACTIVE link + delegated category (`'*'` or the key). **Confidential categories and
  tickets are excluded outright**; `staff_profiles` / `leave_entitlements` have no branch. The
  policies join on `org_links` / `org_delegations`, which carry one extra SELECT-only policy
  (`org_active_links`, `org_active_delegations`: own ACTIVE rows); `access_log` carries an INSERT-only
  `org_hr_audit` policy so a diocesan read lands in the **parish's** log (`detail.orgId`,
  only for HR tickets of an actively linked parish). `ORG_EXTRA_POLICIES` in `table-scopes.ts` lists
  these; `rls.ts` flags any other extra policy. A revoked link or a removed delegation removes access
  at the next statement.
- `absences`: plain columns (dates, `type` key, working days; no reason text). An org ctx reads the
  absences of actively linked parishes, read-only. `listWorkdayCalendar` reads the platform table
  `workday_calendar` through the platform role (`DATABASE_URL_PLATFORM` needed; 0037 grants it SELECT).
- Not here: ticket e-mails/pushes (reference + link only, §25.5), attachment encryption/purge of the
  media rows named by messages, SLA reminders, the diocesan _confidential handler_ path.

**Documents library and notice board (S6: `documents`, `board`; migration `0038_docs_board`).**
Tenant tables `doc_folders`, `doc_files`, `board_posts`, `board_receipts` (`tenant_isolation` +
grant to `churchy_app`; composite tenant FKs; receipts cascade with the post or person).

- `documents`: the audience of a folder is stored in real columns (`access_everyone`,
  `access_roles`, `access_team_ids`). The repository does not know the actor, so the readable
  `folderIds` the server passes are applied in SQL (`listFiles`, `search`): text of a folder the
  actor cannot open is never selected. Search is accent- and case-insensitive substring matching of
  every word over `lower(public.hu_unaccent(title | search_text))` (trigram indexes); the snippet is
  `docSearchSnippet` (contracts), shared with the mock. A folder name is unique ignoring case and
  accents. A file copies filename, type and size from its private `media` row.
- `board`: audience in `audience_everyone` / `audience_roles` / `audience_team_ids`; teams are
  checked against the tenant; `markRead` is an upsert that keeps the first `read_at` and any
  confirmation. `author_person_id` is detached (SET NULL on that column) when the person is deleted.
- **Not built (blocks real data):** an actor-aware RLS predicate on folder/post audiences and on
  `restricted` folders (the session knows the tenant, not the actor: needs an `app.person_id` /
  `app.user_id` setting from the adapter base, role and team membership lookups in policies);
  storage of the bytes (signed URLs, quota, PDF text extraction at upload), encryption at rest of
  restricted folders and the `audit_log` download log (D-75 AC1); the push on publish
  (`board.published`) — the DB adapter has no outbox yet.

With `DATA_ADAPTER_NOTIFICATIONS=db`, `DATA_ADAPTER_ORGANIZATIONS=db` or `DATA_ADAPTER_ABSENCES=db`,
`DATABASE_URL_PLATFORM` is required as well; `DATA_ADAPTER_HR=db` needs `CHURCHY_MASTER_KEY`. Modules that depend on others (`attachments`, `servicePlans`, `assignments` need
`songs`, `people`, `teams`, `locations`, `schedule`, `media` on the same adapter) must be switched together.

`tenants` and `billing` serve **platform tables** (SDD §4.2), so they take a second connection: the
platform role `churchy_platform` (`DATABASE_URL_PLATFORM`, `registerDbAdapter(source, platform)`),
wrapped in the same adapter base (one transaction per call, `app.tenant_id` / `app.org_id` from the
Ctx, role check = `assertPlatformRole`). `churchy_app` gets no grant on them. They persist:

- `tenants.current` / `update` / `updateSiteConfig`: the church row. The module switches live in
  `tenants.site_config` (`modules`, `workspaceModules` — no schema change), the plan in
  `plan_key`, the Munkatér tier in `ws_tier`. `domains` / `redirects` stay on `churchy_app`.
- `billing.listPlans` / `getEntitlementSources` (the query shared with
  `apps/web/server/platform-db` `getEntitlementsRow`: `readEntitlementSources`), billing
  accounts, subscriptions (incl. the plan of a subscription) and invoices of the declared owner.
- Not in the DB adapter: payment processing, invoice issuing, Barion token (D-88); paid or diocesan
  church creation (`tenants.create` with a paid plan or organization is refused: the platform role
  inserts free, unlaunched churches only, 0025).

With `DATA_ADAPTER_TENANTS=db`, `DATA_ADAPTER_BILLING=db` or `DATA_ADAPTER_MEMBERS=db`, `DATABASE_URL_PLATFORM` is required
(start-up fails otherwise); demo mode never sets either.

**Workspace core (S4: `people`, `teams`, `rooms`, `bookings`, `members`).**

- _Bookings_ never double-book: `bookings_no_overlap` (exclusion constraint on
  `(room_id, blocked_period)` for `pending`/`approved`, buffers included) is the guard; the adapter
  turns `23P01` into `CONFLICT` with `details.conflictingBookingId`. Every writer of one room also
  takes `FOR NO KEY UPDATE` on the room row (otherwise concurrent inserts of different overlapping
  slots can deadlock inside the constraint, `40P01`), and a room of another tenant is `NOT_FOUND`
  before the (tenant-blind) constraint can answer. `createSeries` is one transaction with a
  savepoint per occurrence. `src/adapter/workspace.db.test.ts` proves it with parallel
  transactions. Not in the adapter: booking notifications (outbox, D-54) and the service-block job
  (§23.4); `booking_conflicts` is read only.
- _People_ hold personal data, but the SDD encrypts only special-category content (§8.3, HR,
  pastoral), so `people` columns are plain and RLS-protected; the public projection exposes a
  contact field only at visibility `public`. Directory search is accent-insensitive
  (`public.hu_unaccent`), lists use the Hungarian collation of the columns. Deleting a person or
  team detaches their optional bookings/series references; a still-referenced one (assignments,
  HR, plans) is `CONFLICT`.
- _Members_ read/write the tenant table `memberships` on `churchy_app` and read `profiles` (a
  platform table) through the platform role, so `members` needs `DATABASE_URL_PLATFORM` like
  `tenants`/`billing`. `listOwnMemberships` (church switcher) runs on the platform role too
  (migration 0034 adds `invited_at`/`created_at` to its column grant) and lists **active**
  memberships only. `invite` of an address without a profile needs a `UserProvisioner`
  (`registerDbAdapter(…, env, provisionUser)`, Supabase Auth admin, D-04; `auth.users` belongs to
  Supabase); addresses that already have a profile work without. The last active owner of a church
  cannot be demoted or deactivated, also under concurrency (rows locked in `user_id` order).

**Adapter base** (`src/adapter/base.ts`, `createDbAdapterBase(db)`). Repositories only query
through it:

- `run(ctx, fn)` — one transaction per repository call (`withContext`), `app.tenant_id` /
  `app.org_id` set transaction-locally from the ctx. The ctx is validated **before** a connection
  is taken: a missing/malformed ctx or one with both `tenantId` and `orgId` throws `CONTEXT`.
- `read(ctx, empty, fn)` — tenant-scoped read; organization/platform contexts get `empty`.
- `write(ctx, fn)` — tenant-scoped write; `CONTEXT` without a tenant ctx, `FORBIDDEN` when anonymous.
- Before the first query it checks that the connected role is neither superuser nor BYPASSRLS
  (`assertAppRole`) and throws `UnsafeDatabaseRoleError` otherwise — the app must connect as
  `churchy_app`, so a wrong `DATABASE_URL` cannot switch tenant isolation off.
- Errors are mapped by `mapDbError` (`src/adapter/errors.ts`): unique/exclusion → `CONFLICT`,
  foreign key and RLS `WITH CHECK` → `NOT_FOUND` (no existence leak), not-null/check/bad value →
  `VALIDATION`, other privilege errors → `FORBIDDEN`; anything else becomes a `DbAdapterError`
  with only the SQLSTATE, constraint and table (never the driver message, which can hold row
  values). Non-uuid ids are "not found" (`asUuid` / `requireUuid`), never sent to Postgres.

**Registry.** `@churchy/db/register` (`registerDbAdapter()`) registers a `db` factory for every
module in `DB_MODULES`; the pool is created from `DATABASE_URL` on first use. Only
`apps/web/server/data-adapters.ts` imports it; it then calls `adapterRegistry.assertAvailable()`,
so `DATA_ADAPTER_<MODULE>=db` for a module without a DB adapter stops the app at start-up. Every
module not set to `db` stays on the mock adapter.

**Contract suites** (`src/db.contract.test.ts`, part of `pnpm test:contract` and of this package's
tests). With `DATABASE_URL` (or `TEST_DATABASE_URL`) pointing at a disposable database it applies
the auth stub if needed, migrates, loads the contract fixtures (`contractDataset()` from
`@churchy/data-mock/testing`, ids mapped like the seed, `seedDataset`) as the migration role, and
runs the suite of every module in `DB_MODULES` with repositories connected as **`churchy_app`**
(`-c role=churchy_app`, RLS on); the other modules are reported as skipped. Without a database the
file is skipped, unless `REQUIRE_TEST_DATABASE=1` (CI job _Database_), which fails it.

```bash
DATABASE_URL=postgresql://postgres@localhost:5432/churchy_test pnpm --filter @churchy/db db auth-stub
DATABASE_URL=postgresql://postgres@localhost:5432/churchy_test pnpm test:contract
```

## Demo seed

`db seed` loads `createDemoDataset(now)` from `@churchy/data-mock` — the same fixtures the mock adapter
serves — after validating every row with the contract Zod schemas (before and after id mapping).
Readable fixture ids become deterministic UUIDv5s (`seedId("t-szenttivadar")`), so re-seeding is
repeatable: the demo tenants, billing accounts and diocese are deleted (cascade) and re-inserted. Demo
users get a credential-less `auth.users` row. Without a D-30 encryptor the encrypted collections
(pastoral requests, HR tickets, messages, approvals) are **skipped**, never written as plaintext.

## Schema ↔ contract differences

In addition to the deviations listed in `packages/contracts/README.md`:

1. `users` → **`profiles`** keyed on `auth.users.id`; no `password_hash` / `totp_secret_enc` (Supabase
   Auth); `two_factor_enabled` mirrors the Supabase MFA state (D-04).
2. Ids are `uuid`; the mock's readable ids are mapped by the seed.
3. `availability_blocks` `from`/`to` → `from_at`/`to_at`; `locations.geo` is `point` (x = lng, y = lat).
4. `Song.hymnalRefs` is the table `song_hymnal_refs` (with `tenant_id`).
5. Encrypted columns: `data_enc`, `notes_enc` (pastoral requests); `subject_enc`, `data_enc`,
   `handover_enc` (HR tickets — `handover_enc` is new: the _Átadás_ summary is sensitive);
   `body_enc`; `comment_enc`.
6. `bookings.blocked_period` is a generated `tstzrange` (incl. buffers) for the exclusion constraint.
7. `tenants.plan_key` is the `plan_key` enum with an FK to `plans` (contract: string).
8. `absences.working_days` and `leave_entitlements.days_total`/`carried_over` are `numeric(6,1)`;
   `service_rules.time` is `time` — the adapter maps these to numbers / `HH:mm`.
9. `hymnals` and `plan_templates` have a nullable `tenant_id` (platform catalog rows).
10. `events.group_id` has no FK yet (groups are P1); `hr_categories.template_id` likewise (D-86).
11. DB-internal tables without a contract entity: `payment_events` (§19.2) and `audit_log` (§8.2, with
    `actor_user_id` / `actor_org_id`).
12. `media.storage_key` is not unique (the demo shares placeholder files).
