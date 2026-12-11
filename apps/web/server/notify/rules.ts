/**
 * Pure decision logic of the notification service (D-54, SDD §26.1): default channels, quiet
 * hours, the batching window and recipient/channel resolution. No I/O, no clock reads — `now` is
 * always passed in — so it is unit-testable on its own. All date logic is Europe/Budapest.
 */
import type {
  NotificationKind,
  NotificationPref,
  OutboxChannel,
  OutboxRecipient,
} from "@churchy/contracts";
import { addDays, budapestWallClock, toIsoDate } from "@churchy/hu";

export type DeliveryChannel = "in_app" | OutboxChannel;

/** Quiet hours: 22:00 (inclusive) to 07:00 (exclusive), Europe/Budapest (D-54 AC1). */
export const QUIET_START_HOUR = 22;
export const QUIET_END_HOUR = 7;

/** Edits with the same batch key within this window fold into one notification (D-54 AC3). */
export const BATCH_WINDOW_MS = 10 * 60_000;

/** The daily digest covers the last 24 hours. */
export const DIGEST_WINDOW_MS = 24 * 60 * 60_000;

/** Defaults per kind when a person has not set a preference (SDD §26.1 table). In-app always on. */
export const DEFAULT_CHANNELS: Readonly<Record<NotificationKind, readonly DeliveryChannel[]>> = {
  assignmentRequest: ["in_app", "push", "email"],
  assignmentReminder: ["in_app", "push", "email"],
  swapRequest: ["in_app", "push", "email"],
  planReview: ["in_app", "push"],
  planApproved: ["in_app", "push"],
  planChanged: ["in_app", "push"],
  occurrenceMoved: ["in_app", "push"],
  mention: ["in_app", "push"],
  bookingRequested: ["in_app", "push", "email"],
  bookingDecided: ["in_app", "push", "email"],
  bookingConflict: ["in_app", "push", "email"],
  hrTicketUpdate: ["in_app", "email"],
  eventInvitation: ["in_app", "push"],
  eventReminder: ["in_app", "push"],
  facilityDailyList: ["in_app", "email"],
};

export type ChannelDecision = {
  /** Create an in-app notification (always for digest kinds, so the digest has something to list). */
  inApp: boolean;
  /** Individual deliveries, in outbox channels. Empty for digest kinds. */
  outbox: OutboxChannel[];
  /** The person gets this kind in the daily digest instead of individually. */
  digest: boolean;
};

/**
 * Which channels a kind goes to for one recipient. `pref` is the stored preference (absent:
 * defaults, digest off). `hasUser` is false for a person without a login: no in-app, no push.
 */
export function resolveChannels(
  kind: NotificationKind,
  pref: Pick<NotificationPref, "channels" | "digest"> | undefined,
  hasUser: boolean,
): ChannelDecision {
  const channels: readonly DeliveryChannel[] = pref?.channels ?? DEFAULT_CHANNELS[kind];
  const digest = hasUser && (pref?.digest ?? false);
  const inApp = hasUser && (digest || channels.includes("in_app"));
  const outbox: OutboxChannel[] = [];
  if (!digest) {
    if (channels.includes("email")) outbox.push("email");
    if (hasUser && channels.includes("push")) outbox.push("push");
  }
  return { inApp, outbox, digest };
}

/** Whether `now` falls into the quiet hours (22:00–07:00 Budapest). */
export function isQuietHour(now: Date): boolean {
  const { hour } = budapestWallClock(now);
  return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
}

/** The end of the current quiet period (next 07:00 Budapest) as an ISO instant; `null` outside quiet hours. */
export function quietHoursEnd(now: Date): string | null {
  if (!isQuietHour(now)) return null;
  const wall = budapestWallClock(now);
  const date = wall.hour >= QUIET_START_HOUR ? addDays(toIsoDate(wall), 1) : toIsoDate(wall);
  return budapestInstant(date, QUIET_END_HOUR).toISOString();
}

/** Instant of `hour:00` on a Budapest civil date (the hours used here never fall into a DST gap). */
export function budapestInstant(isoDate: string, hour: number): Date {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  const naive = Date.UTC(y, m - 1, d, hour);
  // Offset of Budapest at (roughly) that moment: the wall clock read back as if it were UTC.
  const wall = budapestWallClock(new Date(naive));
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  const guess = naive - (asUtc - naive);
  // Re-check at the corrected instant (the offset may differ across a DST change).
  const check = budapestWallClock(new Date(guess));
  const checkUtc = Date.UTC(check.year, check.month - 1, check.day, check.hour, check.minute);
  return new Date(guess - (checkUtc - naive));
}

/** An earlier delivery that a new one with the same batch key may fold into. */
export type BatchCandidate = { batchKey: string | undefined; at: string };

/** True when an earlier notification with the same batch key is younger than the batch window. */
export function isFoldedIntoBatch(
  batchKey: string | undefined,
  candidates: readonly BatchCandidate[],
  now: Date,
): boolean {
  if (batchKey === undefined) return false;
  return candidates.some((c) => {
    if (c.batchKey !== batchKey) return false;
    const age = now.getTime() - Date.parse(c.at);
    return age >= 0 && age < BATCH_WINDOW_MS;
  });
}

/** Stable identity of a recipient, to drop duplicates in one call. */
export function recipientKey(recipient: OutboxRecipient): string {
  switch (recipient.kind) {
    case "person":
      return `person:${recipient.personId}`;
    case "user":
      return `user:${recipient.userId}`;
    case "persona":
      return `persona:${recipient.persona}`;
  }
}

export function sameRecipient(a: OutboxRecipient, b: OutboxRecipient): boolean {
  return recipientKey(a) === recipientKey(b);
}

/** `kind:n,kind:n` summary of the digest (counts only, never content), in the given order. */
export function digestKindSummary(kinds: readonly NotificationKind[]): string {
  const counts = new Map<NotificationKind, number>();
  for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return [...counts].map(([kind, n]) => `${kind}:${n}`).join(",");
}

/** Notifications from the last 24 hours (inclusive of `now`) belong into today's digest. */
export function isInDigestWindow(createdAt: string, now: Date): boolean {
  const age = now.getTime() - Date.parse(createdAt);
  return age >= 0 && age <= DIGEST_WINDOW_MS;
}
