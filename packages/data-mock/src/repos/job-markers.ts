/** Mock repository: idempotency markers of background jobs (`jobMarkers`, SDD §26). */
import type { JobMarkerRepo } from "@churchy/contracts";
import { JobMarkerKeySchema, parseInput } from "@churchy/contracts";
import { writeTenant, type RepoDeps } from "./helpers";

export function mockJobMarkers({ store }: RepoDeps): JobMarkerRepo {
  return {
    async claim(ctx, key) {
      const tenantId = writeTenant(ctx);
      const clean = parseInput(JobMarkerKeySchema, key);
      const rows = store.data.jobMarkers;
      // Synchronous check-and-insert: atomic in a single-threaded runtime.
      if (rows.some((m) => m.tenantId === tenantId && m.key === clean)) return false;
      rows.push({ tenantId, key: clean, claimedAt: store.nowIso() });
      return true;
    },
  };
}
