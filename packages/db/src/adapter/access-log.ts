/**
 * Access log of sensitive reads (NFR-17, SDD §8.3, §25): one `access_log` row per record that a
 * staff member read, in the SAME transaction as the read, so a read that cannot be logged does
 * not happen (fail closed) and a failed read leaves no entry. Rows hold ids and non-personal
 * facts only — who (`actor_user_id`), which record, which action, when — never the content.
 * The table is append-only for the app role (migration 0035: SELECT + INSERT grants).
 */
import type { Tx } from "../client";
import { accessLog } from "../schema";

export type AccessAction =
  | "read"
  | "list"
  | "status"
  | "assign"
  | "note"
  | "purge"
  // HR (D-71 … D-74, D-85): the thread, messages, approvals, handover and the anonymous channel
  | "create"
  | "update"
  | "messages"
  | "message"
  | "approval"
  | "approvals"
  | "handover"
  | "code"
  | "anonymous_read"
  | "anonymous_reply";

/** What the log is about: a pastoral request (S3) or an HR ticket (S6). */
export type AccessEntity = "pastoral_request" | "hr_ticket";

/** Records that `actorUserId` performed `action` on each of `entityIds` (one row per record). */
export async function logAccess(
  tx: Tx,
  entry: {
    tenantId: string;
    actorUserId: string | null;
    action: AccessAction;
    entity: AccessEntity;
    entityIds: readonly string[];
    detail?: Record<string, unknown>;
  },
): Promise<void> {
  if (entry.entityIds.length === 0) return;
  await tx.insert(accessLog).values(
    entry.entityIds.map((entityId) => ({
      tenantId: entry.tenantId,
      actorUserId: entry.actorUserId,
      action: entry.action,
      entity: entry.entity,
      entityId,
      detail: entry.detail ?? null,
    })),
  );
}

/** Records an event that concerns no single record (the purge count). */
export async function logAccessEvent(
  tx: Tx,
  entry: {
    tenantId: string;
    actorUserId: string | null;
    action: AccessAction;
    entity: AccessEntity;
    detail: Record<string, unknown>;
  },
): Promise<void> {
  await tx.insert(accessLog).values({
    tenantId: entry.tenantId,
    actorUserId: entry.actorUserId,
    action: entry.action,
    entity: entry.entity,
    entityId: null,
    detail: entry.detail,
  });
}
