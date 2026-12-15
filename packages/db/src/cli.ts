/**
 * `pnpm --filter @churchy/db db <command>` — migrations and demo seed. Reads DATABASE_URL from
 * the environment only.
 *
 *   up               apply all pending migrations
 *   down [steps]     revert the newest applied migration(s) (default 1)
 *   reset            revert every applied migration
 *   status           list applied and pending migrations
 *   auth-stub        create a minimal `auth.users` on a plain Postgres (tests/CI; never Supabase)
 *   seed-plans       upsert the 5 plans (PLACEHOLDER prices; catalog data, owner role)
 *   provision-church  one real church on the Munkatér-only plan (plan `munkater`, no public site):
 *                    --slug golgota --name "Golgota Budapest" --denomination <rk|gk|ref|ev|bapt|unit|general>
 *                    --owner-email <invited auth user> --owner-name "Családnév Keresztnév"
 *                    [--ws-tier s50|m150|l300] [--external-site https://…] [--dry-run]
 *   seed             load the D-91 demo fixtures (refused when APP_ENV=production); with
 *                    CHURCHY_MASTER_KEY set the encrypted collections (requests, HR) are seeded too
 *   keys status      per tenant: data key versions and the master key each is wrapped with
 *   keys rotate <tenant-uuid>  add a new data key version (new writes use it)
 *   keys rewrap      re-wrap every data key under the current CHURCHY_MASTER_KEY (after a master
 *                    key rotation; the old key stays in CHURCHY_MASTER_KEY_PREVIOUS until done)
 *   Runbook: docs/runbooks/encryption-key-rotation.md
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createDbAdapterBase } from "./adapter/base";
import { createDb, createPool, type Db } from "./client";
import {
  EnvMasterKeyProvider,
  createDataEncryption,
  hasMasterKey,
  type MasterKeyProvider,
} from "./crypto";
import { appliedMigrations, migrateDown, migrateReset, migrateUp, readJournal } from "./migrate";
import { seedDemo } from "./seed/demo";
import { provisionChurch } from "./provision-church";
import { seedPlans } from "./seed/plans";

const AUTH_STUB = fileURLToPath(new URL("../sql/supabase-auth-stub.sql", import.meta.url));

/** The D-30 service over the owner connection (seed and key maintenance; bypasses RLS). */
function ownerEncryption(db: Db, provider: MasterKeyProvider) {
  return createDataEncryption(createDbAdapterBase(db, { verifyAppRole: false }), provider);
}

/** `--key value` pairs; a bare `--flag` is "true". */
function flags(args: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (!a.startsWith("--")) throw new Error(`unexpected argument ${a}`);
    const next = args[i + 1];
    if (next === undefined || next.startsWith("--")) out[a.slice(2)] = "true";
    else out[a.slice(2)] = args[++i]!;
  }
  return out;
}

async function main(argv: string[]): Promise<void> {
  const [command, arg] = argv;
  const pool = createPool();
  try {
    switch (command) {
      case "up":
        await migrateUp(pool);
        console.log(`Applied: ${(await appliedMigrations(pool)).join(", ") || "none"}`);
        break;
      case "down": {
        const steps = arg === undefined ? 1 : Number.parseInt(arg, 10);
        if (!Number.isInteger(steps) || steps < 1) throw new Error("steps must be ≥ 1");
        console.log(`Reverted: ${(await migrateDown(pool, steps)).join(", ") || "none"}`);
        break;
      }
      case "reset":
        console.log(`Reverted: ${(await migrateReset(pool)).join(", ") || "none"}`);
        break;
      case "status": {
        const applied = new Set(await appliedMigrations(pool));
        for (const e of readJournal()) {
          console.log(`${applied.has(e.tag) ? "applied" : "pending"}  ${e.tag}`);
        }
        break;
      }
      case "auth-stub": {
        if (["staging", "production"].includes(process.env.APP_ENV ?? "")) {
          throw new Error("auth-stub is for plain local/CI Postgres only");
        }
        const res = await pool.query<{ ok: boolean }>(
          "select exists (select 1 from pg_namespace where nspname = 'auth') as ok",
        );
        if (res.rows[0]?.ok) {
          console.log("Schema auth already exists (Supabase or stub) — nothing to do.");
          break;
        }
        await pool.query(readFileSync(AUTH_STUB, "utf8"));
        console.log("Created auth.users stub.");
        break;
      }
      case "seed-plans":
        console.log(`plans: ${await seedPlans(createDb(pool))}`);
        break;
      case "provision-church": {
        if (["demo", "ci", "local"].includes(process.env.APP_ENV ?? "")) {
          throw new Error(
            "provision-church creates a real church: run it against staging/production",
          );
        }
        const f = flags(argv.slice(1));
        const client = await pool.connect();
        try {
          await client.query("begin");
          const result = await provisionChurch(client, {
            slug: f.slug ?? "",
            name: f.name ?? "",
            denomination: f.denomination ?? "",
            ownerEmail: f["owner-email"] ?? "",
            ownerName: f["owner-name"] ?? "",
            ...(f["ws-tier"] === undefined ? {} : { wsTier: f["ws-tier"] }),
            ...(f["external-site"] === undefined ? {} : { externalSiteUrl: f["external-site"] }),
          });
          if (!result.ok) {
            await client.query("rollback");
            throw new Error(
              `provision-church: ${result.reason}${result.detail ? ` (${result.detail})` : ""}`,
            );
          }
          await client.query(f["dry-run"] === "true" ? "rollback" : "commit");
          console.log(
            `${f["dry-run"] === "true" ? "dry run (rolled back): " : ""}church ${result.slug} ${result.tenantId}`,
          );
        } catch (error) {
          await client.query("rollback").catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
        break;
      }
      case "seed": {
        const provider = hasMasterKey() ? new EnvMasterKeyProvider() : undefined;
        const report = await seedDemo(
          createDb(pool),
          provider === undefined
            ? {}
            : { encryptionFor: (tx) => ownerEncryption(tx as unknown as Db, provider) },
        );
        for (const [table, n] of Object.entries(report.counts)) console.log(`${table}: ${n}`);
        for (const [collection, n] of Object.entries(report.skipped)) {
          console.log(
            `skipped ${collection}: ${n} (needs D-30 encryption: set CHURCHY_MASTER_KEY)`,
          );
        }
        break;
      }
      case "keys": {
        const provider = new EnvMasterKeyProvider(); // CONFIG error without CHURCHY_MASTER_KEY
        const db = createDb(pool);
        const encryption = ownerEncryption(db, provider);
        if (arg === "status") {
          const rows = await pool.query<{ tenant_id: string; version: number; kek_id: string }>(
            "select tenant_id, version, kek_id from tenant_data_keys order by tenant_id, version",
          );
          for (const r of rows.rows) {
            const note =
              r.kek_id === provider.currentKekId ? "current master key" : "OLD master key";
            console.log(`${r.tenant_id}  v${r.version}  ${r.kek_id}  ${note}`);
          }
        } else if (arg === "rotate") {
          const tenantId = argv[2];
          if (tenantId === undefined) throw new Error("usage: keys rotate <tenant-uuid>");
          console.log(`data key version ${await encryption.rotateDataKey(tenantId)} created`);
        } else if (arg === "rewrap") {
          const tenants = await pool.query<{ tenant_id: string }>(
            "select distinct tenant_id from tenant_data_keys",
          );
          let total = 0;
          for (const t of tenants.rows) total += await encryption.rewrapDataKeys(t.tenant_id);
          console.log(`rewrapped ${total} data key(s) under ${provider.currentKekId}`);
        } else {
          throw new Error("usage: keys status | keys rotate <tenant-uuid> | keys rewrap");
        }
        break;
      }
      default:
        throw new Error(
          `Unknown command "${command ?? ""}" (up | down | reset | status | auth-stub | seed | seed-plans | provision-church | keys)`,
        );
    }
  } finally {
    await pool.end();
  }
}

main(process.argv.slice(2)).catch((error: unknown) => {
  // Drizzle wraps driver errors; print the database's message, never the query parameters.
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  console.error(cause instanceof Error ? cause.message : cause);
  process.exitCode = 1;
});
