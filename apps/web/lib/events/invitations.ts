import type { EventInvitation, InvitationResponse } from "@churchy/contracts";

/**
 * Pure helpers of the invitation screens (D-59): response counts for the organiser and the reminder
 * offsets the editor offers. The decisions about who may invite or see live in `can()` and
 * `lib/workspace/event-access.ts`.
 */

export const RESPONSES: readonly InvitationResponse[] = ["yes", "maybe", "no", "pending"];

export type ResponseCounts = Readonly<Record<InvitationResponse, number>> & { total: number };

/** How many invitees answered what (`pending` = no answer yet). */
export function countResponses(
  invitations: readonly Pick<EventInvitation, "response">[],
): ResponseCounts {
  const counts = { pending: 0, yes: 0, no: 0, maybe: 0 };
  for (const invitation of invitations) counts[invitation.response] += 1;
  return { ...counts, total: invitations.length };
}

/** Reminder offsets (minutes before the start) the editor offers; the contract allows 5 min … 30 days. */
export const REMINDER_PRESETS: readonly number[] = [15, 60, 180, 1440, 2880, 10080];

/** Invitations of events the person is invited to, as a set of event ids (series masters). */
export const invitedEventIds = (
  invitations: readonly Pick<EventInvitation, "eventId">[],
): ReadonlySet<string> => new Set(invitations.map((i) => i.eventId));
