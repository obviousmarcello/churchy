import "server-only";

import { getPlatformDb, type PlatformQueryable } from "./client";
import { isUuid } from "./queries";

/**
 * One operator change of a church's plan or modules in `audit_log` (S1: the platform role may
 * INSERT there, never read or change entries, 0025). The diff holds plan/tier/module maps only, no
 * names, e-mails or content. The operator is the id of the signed-in platform user.
 */
export async function writeTenantChangeAudit(
  entry: {
    action: string;
    operatorId: string;
    tenantId: string;
    diff: Record<string, unknown>;
  },
  db?: PlatformQueryable,
): Promise<void> {
  const source = db ?? (await getPlatformDb());
  const tenantId = isUuid(entry.tenantId) ? entry.tenantId : null;
  const operator = isUuid(entry.operatorId) ? entry.operatorId : null;
  await source.query(
    `insert into audit_log (tenant_id, actor_user_id, action, entity, entity_id, diff)
     values ($1, $2, $3, 'tenant', $4, $5::jsonb)`,
    [tenantId, operator, entry.action, entry.tenantId, JSON.stringify(entry.diff)],
  );
}
