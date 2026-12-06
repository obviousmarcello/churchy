/**
 * Read-confirmation report of a notice-board post (D-80, FR-508): who was addressed, who has read
 * it, who confirmed it. Pure: the recipients come from `resolveBoardRecipients()`.
 */
import type { BoardPost, BoardReceipt } from "@churchy/contracts";

export interface ReadReport {
  /** People the post is addressed to. */
  readonly recipients: number;
  /** Recipients who opened it. */
  readonly read: number;
  /** Recipients who pressed *Elolvastam* (only meaningful with `requiresConfirmation`). */
  readonly confirmed: number;
  /** Whole percent of the recipients who count as done (confirmed, or read when no confirmation is asked). */
  readonly percent: number;
  /** Recipients who have not done what the post asks, in the order given. */
  readonly pendingIds: readonly string[];
}

export function readReport(
  recipientIds: readonly string[],
  receipts: readonly Pick<BoardReceipt, "personId" | "confirmedAt">[],
  requiresConfirmation: boolean,
): ReadReport {
  const byPerson = new Map(receipts.map((r) => [r.personId, r]));
  let read = 0;
  let confirmed = 0;
  const pendingIds: string[] = [];
  for (const id of recipientIds) {
    const receipt = byPerson.get(id);
    if (receipt !== undefined) read += 1;
    if (receipt?.confirmedAt != null) confirmed += 1;
    const done = requiresConfirmation ? receipt?.confirmedAt != null : receipt !== undefined;
    if (!done) pendingIds.push(id);
  }
  const done = recipientIds.length - pendingIds.length;
  return {
    recipients: recipientIds.length,
    read,
    confirmed,
    percent: recipientIds.length === 0 ? 0 : Math.round((done / recipientIds.length) * 100),
    pendingIds,
  };
}

/** What a reader still has to do with a post. */
export type ReadState = "unread" | "toConfirm" | "done";

export function readState(
  post: Pick<BoardPost, "requiresConfirmation">,
  receipt: Pick<BoardReceipt, "confirmedAt"> | undefined,
): ReadState {
  if (receipt === undefined) return "unread";
  if (post.requiresConfirmation && receipt.confirmedAt === null) return "toConfirm";
  return "done";
}
