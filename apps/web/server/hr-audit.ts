import { getRequestDemoSessionId } from "@/server/repositories";

/**
 * Demo stand-in for the audit log of confidential reads (D-74, NFR-17). The real `audit_log`
 * table is the BE part; this keeps entries in memory per demo session. Entries hold the ticket
 * reference, the reader's person id, the kind of access, the reason and the time, never ticket
 * content.
 *
 * Every access to a confidential ticket is one entry:
 * - `open`: the handler gave a reason and opened the ticket (starts a 30 minute window);
 * - `view`: the ticket was rendered inside that window (every render is logged);
 * - `action`: a handler acted on it (reply, take, close, handover);
 * - `requester`: the requester read their own ticket (no reason needed).
 */
export type ConfidentialAccessKind = "open" | "view" | "action" | "requester";

export interface ConfidentialRead {
  readonly id: string;
  readonly sessionId: string | null;
  readonly tenantId: string;
  readonly ticketId: string;
  readonly reference: string;
  readonly personId: string;
  readonly kind: ConfidentialAccessKind;
  readonly reason: string;
  readonly at: string;
}

/** How long a given reason lets the same person work on the ticket. */
export const GRANT_MINUTES = 30;
const MAX = 2000;

const g = globalThis as { __churchyHrAudit?: ConfidentialRead[] };
const store = (g.__churchyHrAudit ??= []);

export async function logConfidentialRead(
  entry: Omit<ConfidentialRead, "id" | "sessionId">,
): Promise<ConfidentialRead> {
  const sessionId = await getRequestDemoSessionId();
  const row = { ...entry, sessionId, id: `audit-${store.length + 1}-${Date.parse(entry.at)}` };
  store.push(row);
  if (store.length > MAX) store.splice(0, store.length - MAX);
  return row;
}

/** The reason entry that lets `personId` work on the ticket now, if any (30 minutes). */
export async function activeGrantFor(
  ticketId: string,
  personId: string,
  now: Date,
): Promise<ConfidentialRead | undefined> {
  const sessionId = await getRequestDemoSessionId();
  return [...store]
    .reverse()
    .find(
      (r) =>
        r.sessionId === sessionId &&
        r.kind === "open" &&
        r.ticketId === ticketId &&
        r.personId === personId &&
        now.getTime() - Date.parse(r.at) <= GRANT_MINUTES * 60_000,
    );
}

/** The accesses of a ticket, newest first. */
export async function accessesOfTicket(
  tenantId: string,
  ticketId: string,
): Promise<ConfidentialRead[]> {
  const sessionId = await getRequestDemoSessionId();
  return store
    .filter((r) => r.sessionId === sessionId && r.tenantId === tenantId && r.ticketId === ticketId)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Every confidential access of a church, newest first (the inbox shows the last one per ticket). */
export async function accessesOfTenant(tenantId: string): Promise<ConfidentialRead[]> {
  const sessionId = await getRequestDemoSessionId();
  return store
    .filter((r) => r.sessionId === sessionId && r.tenantId === tenantId)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
