/**
 * Invitations, RSVP, reminder offsets and personal iCal feeds of unified events (D-59, SDD §22.2).
 * All three are tenant tables keyed through tenant-consistent foreign keys: an invitation cannot
 * point at an event or a person of another church. `team_id` and `invited_by_person_id` are
 * informational (who the invitation came through / from) and deliberately carry no foreign key,
 * so deleting a team or a person never blocks or rewrites the history of an invitation.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { sameTenantFk, timestamptz } from "./columns";
import { events, people } from "./people";
import { tenantId } from "./platform";

export const eventInvitations = pgTable(
  "event_invitations",
  {
    tenantId: tenantId(),
    eventId: uuid().notNull(),
    personId: uuid().notNull(),
    teamId: uuid(),
    response: text().notNull().default("pending"),
    respondedAt: timestamptz(),
    invitedByPersonId: uuid(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.eventId, t.personId] }),
    index("event_invitations_tenant_id_idx").on(t.tenantId),
    index("event_invitations_person_id_idx").on(t.tenantId, t.personId),
    check(
      "event_invitations_response_check",
      sql`${t.response} in ('pending', 'yes', 'no', 'maybe')`,
    ),
    sameTenantFk("event_invitations_event_id_fkey", t.tenantId, t.eventId, events, "cascade"),
    sameTenantFk("event_invitations_person_id_fkey", t.tenantId, t.personId, people, "cascade"),
  ],
).enableRLS();

export const eventReminders = pgTable(
  "event_reminders",
  {
    tenantId: tenantId(),
    eventId: uuid().notNull(),
    offsetMinutes: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.eventId, t.offsetMinutes] }),
    index("event_reminders_tenant_id_idx").on(t.tenantId),
    check(
      "event_reminders_offset_minutes_check",
      sql`${t.offsetMinutes} between 5 and 43200`,
    ),
    sameTenantFk("event_reminders_event_id_fkey", t.tenantId, t.eventId, events, "cascade"),
  ],
).enableRLS();

/**
 * One personal iCal feed per person (`/munkater/ical/<token>.ics`). Only the SHA-256 of the token
 * is stored. Not `calendar_feeds`: see `docs/02-SDD.md` §22.2 (ADR note in the D-59 report) —
 * that table belongs to the music module (supabase-js, keyed on the login, consent-gated).
 */
export const eventFeeds = pgTable(
  "event_feeds",
  {
    tenantId: tenantId(),
    personId: uuid().notNull(),
    tokenHash: text().notNull(),
    hideDetails: boolean()
      .notNull()
      .default(sql`false`),
    createdAt: timestamptz().notNull().defaultNow(),
    rotatedAt: timestamptz(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.personId] }),
    index("event_feeds_tenant_id_idx").on(t.tenantId),
    unique("event_feeds_token_hash_key").on(t.tokenHash),
    check("event_feeds_token_hash_check", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    sameTenantFk("event_feeds_person_id_fkey", t.tenantId, t.personId, people, "cascade"),
  ],
).enableRLS();
