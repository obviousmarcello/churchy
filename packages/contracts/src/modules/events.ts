import { z } from "zod";
import type { Ctx } from "../ctx";
import {
  HexColorSchema,
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  RichTextSchema,
  SlugSchema,
  TextSchema,
  TimestampsShape,
} from "../primitives";
import { TenantRoleSchema, WorkspaceRoleSchema } from "../roles";

/** Event visibility (SDD ADR-9, §22.1): only `public` + `published` reaches the website. */
export const EventVisibilitySchema = z.enum(["private", "team", "staff", "public"]);
export type EventVisibility = z.infer<typeof EventVisibilitySchema>;

export const EventStatusSchema = z.enum(["draft", "published", "cancelled"]);
export type EventStatus = z.infer<typeof EventStatusSchema>;

/** `calendars` (SDD §22.1). */
export const CalendarSchema = z.object({
  id: IdSchema,
  tenantId: IdSchema,
  name: TextSchema,
  color: HexColorSchema,
  kind: z.enum(["shared", "team", "personal", "absence"]),
  ownerPersonId: IdSchema.nullable(),
  teamId: IdSchema.nullable(),
  defaultVisibility: EventVisibilitySchema,
  /** Who may edit events in this calendar, in addition to `can()` defaults. */
  editors: z.object({
    roles: z.array(z.union([TenantRoleSchema, WorkspaceRoleSchema])),
    teamIds: z.array(IdSchema),
  }),
});
export type Calendar = z.infer<typeof CalendarSchema>;

export const CalendarInputSchema = CalendarSchema.omit({ tenantId: true }).extend({
  id: IdSchema.optional(),
  ownerPersonId: IdSchema.nullable().default(null),
  teamId: IdSchema.nullable().default(null),
  defaultVisibility: EventVisibilitySchema.default("staff"),
  editors: CalendarSchema.shape.editors.default({ roles: [], teamIds: [] }),
});
export type CalendarInput = z.input<typeof CalendarInputSchema>;

/**
 * `events` (SDD §8.2, §10, §22) — one table for public and internal events.
 * All-day events carry local midnight instants (Europe/Budapest) in `startsAt`/`endsAt`.
 * Recurrence: RFC 5545 `rrule` + `exdates`; single-occurrence overrides are child events with
 * `parentEventId` + `recurrenceId` (the original occurrence start).
 */
export const EventSchema = z.object({
  id: IdSchema,
  tenantId: IdSchema,
  calendarId: IdSchema,
  visibility: EventVisibilitySchema,
  slug: SlugSchema,
  title: TextSchema,
  body: RichTextSchema.nullable(),
  startsAt: IsoDateTimeSchema,
  endsAt: IsoDateTimeSchema.nullable(),
  allDay: z.boolean(),
  rrule: z.string().min(1).max(500).nullable(),
  exdates: z.array(IsoDateSchema),
  parentEventId: IdSchema.nullable(),
  recurrenceId: IsoDateTimeSchema.nullable(),
  locationId: IdSchema.nullable(),
  groupId: IdSchema.nullable(),
  teamId: IdSchema.nullable(),
  category: z.string().max(60).nullable(),
  coverMediaId: IdSchema.nullable(),
  status: EventStatusSchema,
  createdBy: IdSchema.nullable(),
  /** Reserved for a later CalDAV/Graph sync (SDD §22.2). */
  externalRef: z.string().nullable(),
  /** Music merge (phase 4): the event's own setlist, set by the music module (not by `EventInput`). */
  setlistId: IdSchema.nullable(),
  /** An https link to YouTube, e.g. the live stream. */
  youtubeUrl: z
    .string()
    .max(500)
    .regex(/^https:\/\/(((www|m|music)\.)?youtube\.com|youtu\.be)\//)
    .nullable(),
  /** Only the creator and music admins see a private event. */
  isPrivate: z.boolean(),
  ...TimestampsShape,
});
export type Event = z.infer<typeof EventSchema>;

export const EventInputSchema = z
  .object({
    id: IdSchema.optional(),
    calendarId: IdSchema,
    visibility: EventVisibilitySchema,
    slug: SlugSchema,
    title: TextSchema,
    body: RichTextSchema.nullable().default(null),
    startsAt: IsoDateTimeSchema,
    endsAt: IsoDateTimeSchema.nullable().default(null),
    allDay: z.boolean().default(false),
    rrule: z
      .string()
      .min(1)
      .max(500)
      .regex(/^(RRULE:)?FREQ=/, { message: "Expected an RFC 5545 RRULE" })
      .nullable()
      .default(null),
    exdates: z.array(IsoDateSchema).default([]),
    parentEventId: IdSchema.nullable().default(null),
    recurrenceId: IsoDateTimeSchema.nullable().default(null),
    locationId: IdSchema.nullable().default(null),
    groupId: IdSchema.nullable().default(null),
    teamId: IdSchema.nullable().default(null),
    category: z.string().max(60).nullable().default(null),
    coverMediaId: IdSchema.nullable().default(null),
    youtubeUrl: EventSchema.shape.youtubeUrl.default(null),
    isPrivate: z.boolean().default(false),
  })
  .refine((e) => e.endsAt === null || Date.parse(e.endsAt) >= Date.parse(e.startsAt), {
    message: "endsAt must not be before startsAt",
    path: ["endsAt"],
  })
  .refine((e) => (e.parentEventId === null) === (e.recurrenceId === null), {
    message: "parentEventId and recurrenceId go together",
    path: ["recurrenceId"],
  });
export type EventInput = z.input<typeof EventInputSchema>;

/**
 * Invitations and RSVP (D-59, SDD §22.2). One row per invited person of an event; a team
 * invitation is expanded to its members when it is sent (`teamId` remembers the source team).
 * For a recurring event the invitation covers the whole series; reminders are per occurrence.
 */
export const InvitationResponseSchema = z.enum(["pending", "yes", "no", "maybe"]);
export type InvitationResponse = z.infer<typeof InvitationResponseSchema>;

export const EventInvitationSchema = z.object({
  tenantId: IdSchema,
  eventId: IdSchema,
  personId: IdSchema,
  /** The team the person was invited through; null for a personal invitation. */
  teamId: IdSchema.nullable(),
  response: InvitationResponseSchema,
  respondedAt: IsoDateTimeSchema.nullable(),
  /** The person who sent the invitation (null: system). */
  invitedByPersonId: IdSchema.nullable(),
  createdAt: IsoDateTimeSchema,
});
export type EventInvitation = z.infer<typeof EventInvitationSchema>;

export const EventInviteInputSchema = z
  .object({
    personIds: z.array(IdSchema).max(500).default([]),
    teamIds: z.array(IdSchema).max(50).default([]),
  })
  .refine((i) => i.personIds.length + i.teamIds.length > 0, {
    message: "Invite at least one person or team",
    path: ["personIds"],
  });
export type EventInviteInput = z.input<typeof EventInviteInputSchema>;

/** Reminder offsets in minutes before the start (5 minutes … 30 days). */
export const EVENT_REMINDER_MIN_MINUTES = 5;
export const EVENT_REMINDER_MAX_MINUTES = 30 * 24 * 60;
export const EventReminderOffsetsSchema = z
  .array(z.number().int().min(EVENT_REMINDER_MIN_MINUTES).max(EVENT_REMINDER_MAX_MINUTES))
  .max(5);

/**
 * Personal iCal feed of unified events (D-59, SDD §22.2): one per person. The URL token is 32
 * random bytes (64 hex digits); only its SHA-256 is stored, so the link is shown once.
 */
export const EventFeedSchema = z.object({
  tenantId: IdSchema,
  personId: IdSchema,
  /** *Részletek elrejtése*: the feed lists busy blocks only. */
  hideDetails: z.boolean(),
  createdAt: IsoDateTimeSchema,
  /** When the token was last regenerated (the old link stopped working then). */
  rotatedAt: IsoDateTimeSchema.nullable(),
});
export type EventFeed = z.infer<typeof EventFeedSchema>;

/** A stored reminder offset (`event_reminders`). */
export const EventReminderRowSchema = z.object({
  tenantId: IdSchema,
  eventId: IdSchema,
  offsetMinutes: z.number().int().min(EVENT_REMINDER_MIN_MINUTES).max(EVENT_REMINDER_MAX_MINUTES),
});
export type EventReminderRow = z.infer<typeof EventReminderRowSchema>;

export const EVENT_FEED_TOKEN_PATTERN = /^[0-9a-f]{64}$/;

/**
 * Window query. Returns non-recurring events overlapping [from, to] and recurring masters whose
 * series may intersect it (`startsAt` ≤ to); expansion (max 400 days) is done by the caller.
 */
export type EventWindow = { from: string; to: string };

/**
 * Module `events` — events and calendars. Anonymous ctx only ever sees events with
 * `visibility = "public"` AND `status = "published"` (negative-tested per visibility, D-57).
 * Fine-grained internal visibility (private/team/staff) is decided by `can()`.
 */
export interface EventRepo {
  /** @public Public, published events in the window, by `startsAt`. */
  listPublic(ctx: Ctx, window: EventWindow & { category?: string }): Promise<Event[]>;
  /** @public A public, published event by slug, or null. */
  getPublicBySlug(ctx: Ctx, slug: string): Promise<Event | null>;
  /** All events in the window, optionally by calendar (anonymous: public+published only). */
  list(ctx: Ctx, window: EventWindow & { calendarIds?: string[] }): Promise<Event[]>;
  /** One by id (anonymous: public+published only). */
  get(ctx: Ctx, id: string): Promise<Event | null>;
  /**
   * Tenant ctx: create/update (new events start as `draft`). CONFLICT on duplicate slug;
   * NOT_FOUND for a `calendarId`/`locationId` outside the tenant.
   */
  upsert(ctx: Ctx, input: EventInput): Promise<Event>;
  /** Tenant ctx: set the status (publish / cancel / back to draft). */
  setStatus(ctx: Ctx, id: string, status: EventStatus): Promise<void>;
  /** Tenant ctx: delete (with its overrides). */
  delete(ctx: Ctx, id: string): Promise<void>;

  /** Tenant ctx: calendars of the tenant (anonymous: none). */
  listCalendars(ctx: Ctx): Promise<Calendar[]>;
  /** Tenant ctx: create/update a calendar. */
  upsertCalendar(ctx: Ctx, input: CalendarInput): Promise<Calendar>;
  /** Tenant ctx: delete a calendar. CONFLICT while it still contains events. */
  deleteCalendar(ctx: Ctx, id: string): Promise<void>;

  // --- Invitations, RSVP and reminders (D-59). Who may invite / see is decided by `can()` above
  // the repository; these only keep tenant isolation and integrity.

  /**
   * Tenant ctx: invites people and (expanded to their members) teams. Idempotent: a person who is
   * already invited keeps their response. NOT_FOUND for an event, person or team outside the
   * tenant. Returns only the **newly created** invitations (they are the ones to notify).
   */
  invite(ctx: Ctx, eventId: string, input: EventInviteInput): Promise<EventInvitation[]>;
  /** Tenant ctx: removes one invitation (and the response with it). NOT_FOUND if there is none. */
  uninvite(ctx: Ctx, eventId: string, personId: string): Promise<void>;
  /**
   * Tenant ctx: the invitations of one event, or of several (`eventIds`, for the reminder job), or
   * of one person across events (`personId`). At least one filter is required (VALIDATION).
   */
  listInvitations(
    ctx: Ctx,
    filter: { eventId?: string; eventIds?: string[]; personId?: string },
  ): Promise<EventInvitation[]>;
  /**
   * Tenant ctx: the **ctx actor's** own answer. NOT_FOUND when the actor's person is not invited
   * (also for anyone without a person record). `pending` is accepted to take an answer back.
   */
  respond(ctx: Ctx, eventId: string, response: InvitationResponse): Promise<EventInvitation>;
  /** Tenant ctx: reminder offsets of an event in minutes before the start, largest first. */
  listReminders(ctx: Ctx, eventId: string): Promise<number[]>;
  /** Tenant ctx: replaces the reminder offsets of an event (deduplicated; empty = none). */
  setReminders(ctx: Ctx, eventId: string, offsetsMinutes: number[]): Promise<number[]>;

  // --- Personal iCal feed (D-59).

  /** Tenant ctx: the actor's own feed settings, or null when they have no feed. */
  getFeed(ctx: Ctx): Promise<EventFeed | null>;
  /**
   * Tenant ctx: creates the actor's feed or **regenerates its token** (the old link stops working
   * at once) and returns the new plaintext token exactly once. `hideDetails` is kept when omitted
   * (default false for a new feed). VALIDATION for an actor without a person record.
   */
  rotateFeed(
    ctx: Ctx,
    options?: { hideDetails?: boolean },
  ): Promise<{ feed: EventFeed; token: string }>;
  /** Tenant ctx: changes the options of the actor's feed without touching the token. NOT_FOUND without a feed. */
  updateFeed(ctx: Ctx, options: { hideDetails: boolean }): Promise<EventFeed>;
  /** Tenant ctx: turns the actor's feed off (the link stops working). */
  deleteFeed(ctx: Ctx): Promise<void>;
  /**
   * Tenant ctx (the feed route uses a system ctx; calendar apps have no session): the feed behind
   * a token, or null for an unknown token. Never reveals whether a malformed token exists.
   */
  findFeedByToken(ctx: Ctx, token: string): Promise<EventFeed | null>;
}
