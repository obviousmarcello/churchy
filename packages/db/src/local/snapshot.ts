import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { AUTH_STUB_SQL, MIGRATION_SQL } from "./sql.generated";

/**
 * A snapshot of the migrated, empty local database (PGlite data directory, gzip), so a demo
 * server starts from it instead of running initdb and every migration (about 2.5 s of the 3.5 s
 * cold start). The demo seed still runs at start: its dates follow the current day. The file is
 * built by `pnpm --filter @churchy/db local:snapshot <dir>` (the web build, demo deployments only)
 * and named after a hash of the SQL, so a stale snapshot is never loaded.
 */

export const LOCAL_EXTENSIONS = { unaccent, btree_gist, pg_trgm };

/** The env var naming the directory of the snapshot (set by the web app's `instrumentation.ts`). */
export const SNAPSHOT_DIR_ENV = "CHURCHY_LOCAL_DB_SNAPSHOT_DIR";

const COLLATION_SQL = `CREATE COLLATION IF NOT EXISTS "hu-HU-x-icu" (provider = icu, locale = 'hu-HU')`;

/** The file name of the snapshot of the current migrations. */
export function localSnapshotName(): string {
  const hash = createHash("sha256").update(COLLATION_SQL).update(AUTH_STUB_SQL);
  for (const { statements } of MIGRATION_SQL) for (const s of statements) hash.update(s);
  return `schema-${hash.digest("hex").slice(0, 16)}.tgz`;
}

/** Runs the collation, the Supabase auth stub and every migration. */
export async function migrateLocal(db: Pick<PGlite, "exec">): Promise<void> {
  // PGlite has ICU but not the predefined ICU collations of a full build.
  await db.exec(COLLATION_SQL);
  await db.exec(AUTH_STUB_SQL);
  for (const { statements } of MIGRATION_SQL) {
    for (const statement of statements) await db.exec(statement);
  }
}

/** Builds the snapshot of the migrated database. */
export async function buildLocalSnapshot(): Promise<Uint8Array> {
  const db = new PGlite({ extensions: LOCAL_EXTENSIONS });
  await migrateLocal(db);
  await db.exec("CHECKPOINT");
  const dump = await db.dumpDataDir("gzip");
  await db.close();
  return new Uint8Array(await dump.arrayBuffer());
}

/** A new migrated database: from the snapshot when one for these migrations exists, else migrated now. */
export async function openMigratedLocal(env: NodeJS.ProcessEnv = process.env): Promise<PGlite> {
  const dir = env[SNAPSHOT_DIR_ENV];
  const file = dir ? join(dir, localSnapshotName()) : null;
  if (file && existsSync(file)) {
    try {
      const db = new PGlite({
        loadDataDir: new Blob([readFileSync(file)]),
        extensions: LOCAL_EXTENSIONS,
      });
      await db.waitReady;
      return db;
    } catch (error) {
      console.warn("[local-db] Could not load the snapshot, migrating instead:", error);
    }
  }
  const db = new PGlite({ extensions: LOCAL_EXTENSIONS });
  await migrateLocal(db);
  return db;
}
