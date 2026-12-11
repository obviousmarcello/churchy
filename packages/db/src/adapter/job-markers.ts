/**
 * DB adapter of module `jobMarkers` (`JobMarkerRepo`, SDD §26): idempotency markers of background
 * jobs. `claim` is one `INSERT … ON CONFLICT DO NOTHING`: the row that was inserted is the claim,
 * so concurrent workers cannot both win. Tenant isolation is RLS (`tenant_isolation`).
 */
import { JobMarkerKeySchema, parseInput, type JobMarkerRepo } from "@churchy/contracts";
import { jobMarkers } from "../schema";
import type { DbAdapterBase } from "./base";

export function dbJobMarkers(base: DbAdapterBase): JobMarkerRepo {
  return {
    claim(ctx, key) {
      return base.write(ctx, async (tx, tenantId) => {
        const clean = parseInput(JobMarkerKeySchema, key);
        const rows = await tx
          .insert(jobMarkers)
          .values({ tenantId, key: clean })
          .onConflictDoNothing()
          .returning({ key: jobMarkers.key });
        return rows.length > 0;
      });
    },
  };
}
