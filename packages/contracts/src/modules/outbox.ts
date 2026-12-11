import type { Ctx } from "../ctx";

/**
 * Outbox (SDD §4.4 *Kimenő levelek*, §26): every email or push that would be sent is stored here
 * instead of leaving the system. The mock adapter keeps the entries in the demo session's store
 * (the outbox viewer renders them with the real templates); the DB adapter keeps them in the
 * `outbox` table, where the sending worker picks them up once `notBefore` has passed.
 *
 * Privacy (CLAUDE.md, D-54 AC4): `params` are short scalars only and never carry pastoral or HR
 * content — for requests and HR tickets only the reference number and an app link. The one
 * exception is the contact form (D-12): its email to the office IS the delivery of the visitor's
 * message, so `contact.message` may carry the message text (see `LONG_TEXT_PARAMS`).
 */
export type OutboxChannel = "email" | "push";

/** Role-based mailboxes and recipients whose address is not a person record. */
export type OutboxPersona =
  | "office"
  | "requester"
  | "hrHandlers"
  | "roomManagers"
  | "planApprovers"
  | "team"
  | "billingContact";

/** Who would receive the message: a person record, a login, or a persona. */
export type OutboxRecipient =
  | { kind: "person"; personId: string }
  | { kind: "user"; userId: string }
  | { kind: "persona"; persona: OutboxPersona };

/** Template keys, one per kind of message (rendered by the outbox viewer / `packages/notify`). */
export type OutboxTemplate =
  | "request.officeNotification"
  | "request.confirmation"
  | "hr.ticketCreated"
  | "hr.ticketReceived"
  | "hr.ticketUpdated"
  | "hr.slaReminder"
  | "hr.slaOverdue"
  | "event.invitation"
  | "event.reminder"
  | "assignment.requested"
  | "assignment.swapRequested"
  | "assignment.swapAccepted"
  | "assignment.reminder"
  | "assignment.declined"
  | "assignment.swapLeader"
  | "booking.requested"
  | "booking.decided"
  | "booking.holdExpired"
  | "booking.conflict"
  | "booking.dailyList"
  | "plan.reviewRequested"
  | "plan.approved"
  | "plan.mention"
  | "member.invitation"
  | "billing.paymentFailed"
  | "contact.message"
  | "music.eventAdded"
  | "music.eventReminder"
  | "music.setlist"
  | "board.published"
  | "notify.digest"
  | "service.cancelled"
  | "service.moved"
  | "service.planChanged";

export type OutboxParams = Record<string, string | number | boolean | null>;

export type OutboxEntry = {
  id: string;
  /** ISO instant when the message would have been sent. */
  at: string;
  channel: OutboxChannel;
  template: OutboxTemplate;
  recipient: OutboxRecipient;
  /** Tenant the message belongs to; null for organization-level messages. */
  tenantId: string | null;
  params: OutboxParams;
  /**
   * ISO instant before which the message must not be delivered (quiet hours, D-54 AC3). Absent:
   * deliver at `at`.
   */
  notBefore?: string;
};

export type OutboxDraft = Omit<OutboxEntry, "id" | "at">;

/** Filter for `MockStore.listOutbox`. */
export type OutboxFilter = {
  tenantId?: string;
  channel?: OutboxChannel;
  template?: OutboxTemplate;
};

const MAX_PARAM_LENGTH = 200;
const MAX_LONG_PARAM_LENGTH = 3000;

/**
 * Params that may carry longer free text, per template. Only the contact form's message: the
 * visitor writes to the office, and the email is how the message reaches it (D-12, SDD §7.5).
 * Request and HR templates never appear here.
 */
export const LONG_TEXT_PARAMS: Partial<Record<OutboxTemplate, readonly string[]>> = {
  "contact.message": ["message"],
  /** The facility daily list: one line per booking, with setup notes (SDD §23.5). */
  "booking.dailyList": ["list"],
};

/**
 * Rejects non-scalar or long params so no free text can leak into a message (D-54 AC4).
 * `longTextKeys` (from `LONG_TEXT_PARAMS`) may be strings of up to 3,000 characters.
 */
export function assertSafeParams(
  params: Record<string, unknown>,
  longTextKeys: readonly string[] = [],
): void {
  for (const [key, value] of Object.entries(params)) {
    const max = longTextKeys.includes(key) ? MAX_LONG_PARAM_LENGTH : MAX_PARAM_LENGTH;
    const scalar =
      value === null ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      (typeof value === "string" && value.length <= max);
    if (!scalar) throw new TypeError(`Outbox param "${key}" must be a short scalar`);
  }
}

export type OutboxAppend = Omit<OutboxEntry, "id" | "at"> & { at?: string };

/**
 * Module `outbox` — stored outgoing email and push messages. Tenant ctx only: an organization or
 * platform ctx lists nothing and cannot append; anonymous visitors cannot append or list.
 */
export interface OutboxRepo {
  /** Tenant ctx: stores a message of the ctx tenant (`entry.tenantId` is forced to it). */
  append(ctx: Ctx, entry: OutboxAppend): Promise<OutboxEntry>;
  /** The tenant's messages, newest first. */
  list(ctx: Ctx, options?: { limit?: number }): Promise<OutboxEntry[]>;
}
