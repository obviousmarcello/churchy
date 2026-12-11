/**
 * How every table is scoped (SDD §4.2). The automated schema check (`schema.test.ts`, and
 * `db.test.ts` against a real database) fails when a table is added without being classified
 * here, or when a tenant table lacks a non-null, indexed `tenant_id`. D-03 builds the RLS
 * policies from the same classification.
 *
 * - `tenant`: tenant-owned; `tenant_id uuid not null` + index. RLS keyed on `app.tenant_id`.
 * - `catalog`: platform rows (`tenant_id` null) shared with tenant rows (`tenant_id` set).
 * - `platform`: no tenant owner (platform catalogs, users, organizations, billing, audit).
 *   A `tenant_id` column here is an optional reference, never an owner.
 *
 * `MUSIC_TABLES` are the music module's tables (Music Sheet DB, PLAN §4): the only tables the
 * role `churchy_music` (per-request music JWT through PostgREST, ADR-20) may access.
 *
 * `hr` marks the tables that additionally get the diocesan `app.org_id` branch (§4.2, §25.7).
 */
export type TableScope = "tenant" | "catalog" | "platform";

/**
 * Tenant tables whose app-role grant is narrower than the canonical `SELECT, INSERT, UPDATE,
 * DELETE` (migration 0035): the access log is append-only (nobody can rewrite who read what), and
 * a data key is never deleted (its ciphertext would become unreadable). RLS is still the
 * canonical `tenant_isolation` policy; only the grant is reduced.
 */
export const APP_GRANTS = {
  access_log: "SELECT, INSERT",
  tenant_data_keys: "SELECT, INSERT, UPDATE",
} as const satisfies Record<string, string>;

/** The privileges the app role holds on a tenant/catalog table (`GRANT … ON TABLE … TO churchy_app`). */
export const appGrant = (table: string): string =>
  (APP_GRANTS as Record<string, string>)[table] ?? "SELECT, INSERT, UPDATE, DELETE";

export const TABLE_SCOPES = {
  // platform & tenancy
  plans: "platform",
  organizations: "platform",
  tenants: "platform",
  profiles: "platform",
  platform_operators: "platform",
  org_memberships: "platform",
  deals: "platform",
  billing_accounts: "platform",
  subscriptions: "platform",
  invoices: "platform",
  payment_events: "platform",
  audit_log: "platform",
  site_drafts: "platform",
  site_build_quota: "platform",
  workday_calendar: "platform",
  notification_prefs: "platform",
  domains: "tenant",
  redirects: "tenant",
  memberships: "tenant",
  org_links: "tenant",
  org_delegations: "tenant",
  // website
  media: "tenant",
  locations: "tenant",
  schedule_periods: "tenant",
  service_rules: "tenant",
  service_exceptions: "tenant",
  service_occurrences: "tenant",
  announcements: "tenant",
  posts: "tenant",
  pages: "tenant",
  form_definitions: "tenant",
  pastoral_requests: "tenant",
  contact_messages: "tenant",
  contact_sequences: "tenant",
  // S1/S3 security core: encryption keys, sensitive-read access log, request reference counter
  tenant_data_keys: "tenant",
  access_log: "tenant",
  request_sequences: "tenant",
  // people, calendars, rooms
  people: "tenant",
  availability_blocks: "tenant",
  teams: "tenant",
  team_positions: "tenant",
  team_members: "tenant",
  calendars: "tenant",
  events: "tenant",
  rooms: "tenant",
  service_room_blocks: "tenant",
  booking_series: "tenant",
  bookings: "tenant",
  booking_conflicts: "tenant",
  // worship
  hymnals: "catalog",
  song_hymnal_refs: "tenant",
  attachments: "tenant",
  attachment_takedowns: "tenant",
  plan_templates: "catalog",
  service_plans: "tenant",
  plan_items: "tenant",
  plan_comments: "tenant",
  song_usages: "tenant",
  assignments: "tenant",
  // music module (docs/music-merge/PLAN.md §4, MUSIC_TABLES); songs/arrangements replace Churchy's
  annotations: "tenant",
  announcement_calendars: "tenant",
  announcement_settings: "tenant",
  app_config: "tenant",
  app_modules: "tenant",
  arrangements: "tenant",
  calendar_feeds: "tenant",
  course_images: "tenant",
  course_lessons: "tenant",
  courses: "tenant",
  email_templates: "tenant",
  mixer_settings: "tenant",
  notification_preferences: "tenant",
  projection_themes: "tenant",
  projection_video_uploads: "tenant",
  push_subscriptions: "tenant",
  scripture_books: "catalog",
  scripture_translations: "tenant",
  song_rights: "catalog",
  scripture_verse_cache: "catalog",
  setlist_item_durations: "tenant",
  service_areas: "tenant",
  course_areas: "tenant",
  service_area_paths: "tenant",
  service_area_members: "tenant",
  service_area_roles: "tenant",
  volunteer_templates: "tenant",
  volunteer_template_areas: "tenant",
  volunteer_template_members: "tenant",
  event_volunteers: "tenant",
  event_volunteer_areas: "tenant",
  notification_deliveries: "tenant",
  event_area_notes: "tenant",
  event_team_notes: "tenant",
  setlist_item_volunteers: "tenant",
  event_image_sets: "tenant",
  event_projection_controllers: "tenant",
  live_sessions: "tenant",
  event_images: "tenant",
  event_announcements: "tenant",
  event_announcement_entries: "tenant",
  event_blocks: "tenant",
  setlist_item_blocks: "tenant",
  setlist_item_themes: "tenant",
  setlist_items: "tenant",
  setlists: "tenant",
  sheet_marks: "tenant",
  song_image_arrangements: "tenant",
  song_image_pages: "tenant",
  song_image_stray_files: "tenant",
  song_images: "tenant",
  song_link_arrangements: "tenant",
  song_links: "tenant",
  song_pdf_arrangements: "tenant",
  song_pdf_uploads: "tenant",
  song_pdfs: "tenant",
  song_rights_proposals: "tenant",
  song_rights_research_settings: "tenant",
  song_scores: "tenant",
  song_sound_file_arrangements: "tenant",
  song_sound_file_uploads: "tenant",
  song_sound_files: "tenant",
  songs: "tenant",
  stray_files: "tenant",
  user_arrangement_views: "tenant",
  user_arrangements: "tenant",
  user_file_views: "tenant",
  // HR
  hr_categories: "tenant",
  hr_tickets: "tenant",
  hr_ticket_messages: "tenant",
  hr_approvals: "tenant",
  hr_anonymous_codes: "tenant",
  absences: "tenant",
  staff_profiles: "tenant",
  leave_entitlements: "tenant",
  // notifications
  notifications: "tenant",
  outbox: "tenant",
  // internal documents library and notice board (D-79, D-80)
  doc_folders: "tenant",
  doc_files: "tenant",
  board_posts: "tenant",
  board_receipts: "tenant",
  // background-job idempotency markers (SDD §26)
  job_markers: "tenant",
  // event invitations, reminders and personal iCal feeds (D-59)
  event_invitations: "tenant",
  event_reminders: "tenant",
  event_feeds: "tenant",
} as const satisfies Record<string, TableScope>;

export type TableName = keyof typeof TABLE_SCOPES;

/** Tables with the diocesan HR delegation branch (SDD §4.2: `hr_*`, absences, entitlements, staff profiles). */
export const HR_TABLES: readonly TableName[] = [
  "hr_categories",
  "hr_tickets",
  "hr_ticket_messages",
  "hr_approvals",
  "absences",
  "leave_entitlements",
  "staff_profiles",
];

/**
 * Non-HR tables that carry ONE named, narrowly scoped diocesan policy besides `tenant_isolation`
 * (migration 0037): a diocesan session sees its own ACTIVE link and delegation rows (the HR
 * policies join on them) and may append the log entry of its own HR read/action to the parish's
 * access log. Nothing else; `rls.ts` flags any other extra policy.
 */
export const ORG_EXTRA_POLICIES: Readonly<Partial<Record<TableName, readonly string[]>>> = {
  org_links: ["org_active_links"],
  org_delegations: ["org_active_delegations"],
  access_log: ["org_hr_audit"],
};

/**
 * Churchy tables the music role shares (phase 4): besides `tenant_isolation` they carry the
 * RESTRICTIVE `music_scope` policy that limits `churchy_music` to the music calendar and its events.
 */
export const MUSIC_SHARED_TABLES: readonly TableName[] = ["calendars", "events"];

/** Music module tables: also granted to `churchy_music`; no other table is (0007_music_rls). */
export const MUSIC_TABLES: readonly TableName[] = [
  "calendars",
  "events",
  "annotations",
  "announcement_calendars",
  "announcement_settings",
  "app_config",
  "app_modules",
  "arrangements",
  "calendar_feeds",
  "course_images",
  "course_lessons",
  "courses",
  "email_templates",
  "mixer_settings",
  "notification_preferences",
  "projection_themes",
  "projection_video_uploads",
  "push_subscriptions",
  "scripture_books",
  "scripture_translations",
  "song_rights",
  "scripture_verse_cache",
  "setlist_item_durations",
  "event_blocks",
  "event_image_sets",
  "event_projection_controllers",
  "live_sessions",
  "event_images",
  "event_announcements",
  "event_announcement_entries",
  "service_areas",
  "course_areas",
  "service_area_paths",
  "service_area_members",
  "service_area_roles",
  "volunteer_templates",
  "volunteer_template_areas",
  "volunteer_template_members",
  "event_volunteers",
  "event_volunteer_areas",
  "notification_deliveries",
  "event_area_notes",
  "event_team_notes",
  "setlist_item_volunteers",
  "setlist_item_blocks",
  "setlist_item_themes",
  "setlist_items",
  "setlists",
  "sheet_marks",
  "song_image_arrangements",
  "song_image_pages",
  "song_image_stray_files",
  "song_images",
  "song_link_arrangements",
  "song_links",
  "song_pdf_arrangements",
  "song_pdf_uploads",
  "song_pdfs",
  "song_rights_proposals",
  "song_rights_research_settings",
  "song_scores",
  "song_sound_file_arrangements",
  "song_sound_file_uploads",
  "song_sound_files",
  "songs",
  "stray_files",
  "user_arrangement_views",
  "user_arrangements",
  "user_file_views",
];

export function tablesWithScope(scope: TableScope): TableName[] {
  return (Object.keys(TABLE_SCOPES) as TableName[]).filter((t) => TABLE_SCOPES[t] === scope);
}

/**
 * What the platform role `churchy_platform` (0025/0026_platform_role, SDD §4.2) may do. It serves
 * everything that has no tenant context yet (host resolution, profile bootstrap, plan lookups) and
 * the INSERTs that create a church. Every table not listed here is denied to it entirely; tenant
 * tables are never readable (exceptions: the host-lookup columns of `domains`, the session columns
 * of `memberships`, and — 0036 — the declared organization's rows of `org_links` / `org_delegations`)
 * and never deletable. `src/rls.ts` checks the live grants and policies against this record.
 *
 * - `select`: `true` = whole table (policy `platform_read`); a column list = column-level grant
 *   (`domains`: policy `platform_host_lookup`, otherwise `platform_read`).
 * - `insert`: INSERT only (policy `platform_insert`); tenant-scoped tables admit a FRESH tenant only.
 *   A column list is a column-level grant.
 * - `update` (policy `platform_update`): `site_drafts`, `site_build_quota`, and — 0030 — a column list on
 *   `tenants`, `billing_accounts` and `subscriptions`. `delete`: the two site-builder tables only.
 * - `bound`: the policies of these commands are keyed on the declared context (`app.tenant_id` /
 *   `app.org_id`, set by the adapter base from the Ctx) and never `true`; a statement without a
 *   context touches no row. `rls.ts` checks the policy text.
 */
export interface PlatformAccess {
  readonly select?: true | readonly string[];
  readonly insert?: true | readonly string[];
  readonly update?: true | readonly string[];
  readonly delete?: true;
  readonly bound?: readonly ("read" | "insert" | "update")[];
}

export const PLATFORM_ROLE_ACCESS: Readonly<Partial<Record<TableName, PlatformAccess>>> = {
  plans: { select: true },
  // 0037: the working-day calendar (public holidays), read by the `absences` repository.
  workday_calendar: { select: true },
  // 0036: the platform ctx creates organizations and deals; an organization ctx keeps its own members.
  organizations: {
    select: true,
    insert: ["id", "kind", "name", "slug", "denomination", "settings", "created_at", "updated_at"],
  },
  org_memberships: {
    select: true,
    insert: ["org_id", "user_id", "roles", "category_scopes", "parish_scopes"],
    update: ["roles", "category_scopes", "parish_scopes"],
    bound: ["insert", "update"],
  },
  deals: {
    select: true,
    insert: [
      "id",
      "organization_id",
      "plan_keys",
      "parish_limit",
      "price_terms",
      "valid_from",
      "valid_to",
    ],
    update: ["plan_keys", "parish_limit", "price_terms", "valid_from", "valid_to"],
  },
  // 0036: the declared organization's side of its parish links and (active) HR delegations.
  org_links: {
    select: true,
    insert: [
      "id",
      "org_id",
      "tenant_id",
      "status",
      "requested_by",
      "approved_by_parish",
      "approved_by_org",
      "linked_at",
      "revoked_at",
    ],
    update: ["status", "approved_by_org", "linked_at", "revoked_at"],
    bound: ["read", "insert", "update"],
  },
  org_delegations: { select: true, bound: ["read"] },
  // 0036: per-user preferences, for members of the declared tenant.
  notification_prefs: {
    select: true,
    insert: ["user_id", "kind", "channels", "digest"],
    update: ["channels", "digest"],
    bound: ["read", "insert", "update"],
  },
  // 0030: the settings of the declared tenant (module switches live in `site_config`), its plan and tier.
  tenants: {
    select: true,
    insert: true,
    update: [
      "denomination",
      "launched_at",
      "name",
      "plan_key",
      "site_config",
      "status",
      "updated_at",
      "ws_tier",
    ],
    bound: ["update"],
  },
  // 0030: billing rows of the declared owner only (never `barion_token_ref`).
  billing_accounts: {
    select: [
      "address",
      "created_at",
      "email",
      "id",
      "name",
      "owner_id",
      "owner_type",
      "payment_method",
      "tax_number",
      "updated_at",
    ],
    insert: ["address", "email", "name", "owner_id", "owner_type", "payment_method", "tax_number"],
    update: ["address", "email", "name", "payment_method", "tax_number", "updated_at"],
    bound: ["read", "insert", "update"],
  },
  subscriptions: {
    select: true,
    insert: [
      "billing_account_id",
      "current_period_end",
      "deal_id",
      "period",
      "plan_key",
      "quantity",
      "status",
      "tenant_id",
    ],
    update: ["current_period_end", "plan_key", "status"],
    bound: ["read", "insert", "update"],
  },
  invoices: { select: true, bound: ["read"] },
  profiles: { select: true, insert: true },
  audit_log: { insert: true },
  // 0032: the signed-in person's active membership is read to learn their church (columns that decide the actor).
  memberships: {
    insert: true,
    select: [
      "active",
      "created_at",
      "group_ids",
      "hr_category_ids",
      "invited_at",
      "role",
      "room_ids",
      "team_ids",
      "tenant_id",
      "user_id",
      "ws_roles",
    ],
  },
  // 0032: who may open the platform console.
  platform_operators: { select: true },
  people: { insert: true },
  domains: { select: ["tenant_id", "hostname", "is_primary", "verified_at", "tls_status"] },
  // 0027_site_builder: drafts of the site builder (platform table) ...
  site_drafts: { select: true, insert: true, update: true, delete: true },
  // 0029_site_build_public: abuse and cost counters of the public builder.
  site_build_quota: { select: true, insert: true, update: true, delete: true },
  // ... and the fresh-tenant seeding of a drafted church (INSERT only, fresh tenant only).
  media: { insert: true },
  locations: { insert: true },
  schedule_periods: { insert: true },
  service_rules: { insert: true },
  announcements: { insert: true },
  posts: { insert: true },
  pages: { insert: true },
};
