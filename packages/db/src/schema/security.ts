// Application-level encryption keys, the sensitive-read access log and the request reference
// counter (S1 D-30, S3 D-28/D-29; SDD §8.3). All tenant tables: RLS keyed on `app.tenant_id`.
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { bytea, idColumn, tenantIndexes, timestamptz } from "./columns";
import { tenantId } from "./platform";

/**
 * Per-tenant data keys (envelope encryption, SDD §8.3). `wrapped_key` is the AES-256-GCM data key
 * encrypted under a platform master key (`kek_id` names which one); the master key itself never
 * touches the database. Versioned: a rotation adds a version, and ciphertext names the version it
 * used. Useless without the master key, so the app role may read and write it for its own tenant.
 */
export const tenantDataKeys = pgTable(
  "tenant_data_keys",
  {
    tenantId: tenantId(),
    version: integer().notNull(),
    wrappedKey: bytea().notNull(),
    kekId: text().notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
    rewrappedAt: timestamptz(),
  },
  (t) => [
    ...tenantIndexes("tenant_data_keys", t),
    primaryKey({ name: "tenant_data_keys_pkey", columns: [t.tenantId, t.version] }),
    check("tenant_data_keys_version_check", sql`${t.version} >= 1`),
  ],
).enableRLS();

/**
 * Access log of sensitive reads (NFR-17, SDD §8.3, §25): who (`actor_user_id`) read which request
 * (`entity_id`), when. Append-only for the app role (SELECT + INSERT grants only). Ids and
 * non-personal facts only: never the content of what was read. No foreign key to the entity (an
 * entry outlives a purged request); it is removed only with its tenant.
 */
export const accessLog = pgTable(
  "access_log",
  {
    id: idColumn(),
    tenantId: tenantId(),
    actorUserId: uuid(),
    /** `read` | `list` | `status` | `assign` | `note` | `purge`. */
    action: text().notNull(),
    /** `pastoral_request`. */
    entity: text().notNull(),
    entityId: uuid(),
    /** Non-personal facts (e.g. the purge count). */
    detail: jsonb().$type<Record<string, unknown>>(),
    at: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    ...tenantIndexes("access_log", t),
    index("access_log_tenant_id_at_idx").on(t.tenantId, t.at),
    index("access_log_entity_idx").on(t.tenantId, t.entity, t.entityId),
  ],
).enableRLS();

/**
 * Per-church, per-prefix, per-year counter behind the request reference numbers
 * (`KER-2026-0042`): unique and gapless per year even when old requests are purged.
 */
export const requestSequences = pgTable(
  "request_sequences",
  {
    tenantId: tenantId(),
    prefix: text().notNull(),
    year: smallint().notNull(),
    lastSerial: integer().notNull().default(0),
  },
  (t) => [
    ...tenantIndexes("request_sequences", t),
    primaryKey({ name: "request_sequences_pkey", columns: [t.tenantId, t.prefix, t.year] }),
    check("request_sequences_last_serial_check", sql`${t.lastSerial} >= 0`),
  ],
).enableRLS();
