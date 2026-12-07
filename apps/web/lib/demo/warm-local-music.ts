import { join } from "node:path";
import { demoModeEnabled } from "./flag";

/**
 * In a demo deployment without Supabase, the music module runs on an in-process database
 * (`@churchy/db/local`) that takes seconds to start. This starts it when the server instance
 * starts, in the background, from the build's snapshot (`.local-db/`, see
 * `packages/db/src/local/snapshot.ts`) when there is one. A failure here only logs: the first
 * music request starts it again.
 */
export function warmLocalMusic(env: NodeJS.ProcessEnv = process.env): void {
  if (!demoModeEnabled(env)) return;
  if (env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY && env.SUPABASE_JWT_SECRET) return;
  env.CHURCHY_LOCAL_DB_SNAPSHOT_DIR ??= join(process.cwd(), ".local-db");
  void import("@churchy/db/local")
    .then(({ localDatabase }) => localDatabase())
    .catch((error: unknown) => console.warn("[local-db] Warm-up failed:", error));
}
