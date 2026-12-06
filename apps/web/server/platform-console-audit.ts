import type { ModuleKey, WorkspaceModuleKey, WsTier } from "@churchy/contracts";
import { platformDbEnabled, writeTenantChangeAudit } from "@/server/platform-db";

/**
 * Audit trail of the platform console (owner decision 2026-12-06): every change an operator makes
 * to a church's plan, Munkatér tier or module switches is recorded with who (the operator's id),
 * when, which church and the before/after of the plan, tier and module maps. No personal data
 * beyond the operator's id, no church content.
 *
 * The audit log deliverable (D-40) is not built yet. What exists is the `audit_log` table, which the
 * platform database role may INSERT into (migration 0025). With a platform database the entry goes
 * there; in every mode it is also written as one structured application-log line (the fallback the
 * other audit calls use until D-40) and kept in memory for tests and the demo.
 */

export type PlatformAuditAction = "tenant.plan.change" | "tenant.modules.change";

/** What the console may change about a church. */
export interface TenantSettingsSnapshot {
  readonly planKey: string;
  readonly wsTier: WsTier;
  readonly modules: Partial<Record<ModuleKey, boolean>>;
  readonly workspaceModules: Partial<Record<WorkspaceModuleKey, boolean>>;
}

export interface PlatformAuditEntry {
  readonly action: PlatformAuditAction;
  readonly operatorId: string;
  readonly tenantId: string;
  readonly at: string;
  readonly before: TenantSettingsSnapshot;
  readonly after: TenantSettingsSnapshot;
}

const MAX_MEMORY = 500;
const g = globalThis as { __churchyPlatformAudit?: PlatformAuditEntry[] };
const memory = (g.__churchyPlatformAudit ??= []);

/** The entries kept in memory (oldest first); for tests and the demo. */
export function platformAuditEntries(tenantId?: string): readonly PlatformAuditEntry[] {
  return tenantId === undefined ? [...memory] : memory.filter((e) => e.tenantId === tenantId);
}

export function resetPlatformAuditForTests(): void {
  memory.length = 0;
}

export async function recordPlatformAudit(entry: PlatformAuditEntry): Promise<void> {
  memory.push(entry);
  if (memory.length > MAX_MEMORY) memory.splice(0, memory.length - MAX_MEMORY);
  console.info(JSON.stringify({ type: `audit.platform.${entry.action}`, ...entry }));
  if (!platformDbEnabled()) return;
  try {
    await writeTenantChangeAudit({
      action: entry.action,
      operatorId: entry.operatorId,
      tenantId: entry.tenantId,
      diff: {
        at: entry.at,
        operatorId: entry.operatorId,
        before: entry.before,
        after: entry.after,
      },
    });
  } catch {
    // The change is made and the entry is in the application log above; report, never hide.
    console.error(
      JSON.stringify({
        type: "audit.platform.persist_failed",
        action: entry.action,
        tenantId: entry.tenantId,
      }),
    );
  }
}
