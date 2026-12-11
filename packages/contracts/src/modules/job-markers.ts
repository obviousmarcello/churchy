import { z } from "zod";
import type { Ctx } from "../ctx";

/** Longest marker key (`<queue>:<entity id>:<variant>`). */
export const JOB_MARKER_KEY_MAX = 200;

export const JobMarkerKeySchema = z.string().trim().min(1).max(JOB_MARKER_KEY_MAX);

/** A claimed marker (stored by the mock adapter; the DB table is `job_markers`). */
export const JobMarkerSchema = z.object({
  tenantId: z.string().min(1),
  key: JobMarkerKeySchema,
  claimedAt: z.iso.datetime({ offset: true }),
});
export type JobMarker = z.infer<typeof JobMarkerSchema>;

/**
 * Module `jobMarkers` — idempotency of background jobs (SDD §26). A job claims a key before it
 * does its work for one entity; a second run (retry, overlapping schedule, demo button pressed
 * twice) finds the key taken and skips. Keys are namespaced `"<queue>:<entity id>:<variant>"`,
 * e.g. `"rota-reminders:<assignmentId>:3d"`. Markers hold no content, only the key and the time.
 */
export interface JobMarkerRepo {
  /**
   * @staff Tenant ctx, not anonymous (jobs use `systemCtx(tenantId)`). Atomic: returns `true`
   * when `key` was not claimed before in this tenant (and is now), `false` when it already was.
   * VALIDATION for an empty or over-long key; CONTEXT for organization/platform contexts.
   */
  claim(ctx: Ctx, key: string): Promise<boolean>;
}
