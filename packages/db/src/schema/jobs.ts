/**
 * Idempotency markers of background jobs (`job_markers`, SDD §26): a job claims
 * `"<queue>:<entity id>:<variant>"` before acting on one entity, so a retry or an overlapping run
 * skips it. Holds no content, only the key and the time.
 */
import { index, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { timestamptz } from "./columns";
import { tenantId } from "./platform";

export const jobMarkers = pgTable(
  "job_markers",
  {
    tenantId: tenantId(),
    key: text().notNull(),
    claimedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.key] }),
    index("job_markers_tenant_id_claimed_at_idx").on(t.tenantId, t.claimedAt),
  ],
).enableRLS();
