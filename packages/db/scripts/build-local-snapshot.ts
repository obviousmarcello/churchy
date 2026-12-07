// Writes the snapshot of the migrated local database (src/local/snapshot.ts) into <dir>, removing
// older snapshots there. Only demo deployments use it: without DEMO_MODE=1 it writes nothing.
//   pnpm --filter @churchy/db local:snapshot <dir>
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildLocalSnapshot, localSnapshotName } from "../src/local/snapshot";

const target = process.argv[2];
if (!target) throw new Error("usage: local:snapshot <dir>");
const dir = resolve(process.env.INIT_CWD ?? process.cwd(), target);

if (process.env.DEMO_MODE !== "1") {
  console.log("[local-db] DEMO_MODE is not 1: no snapshot.");
  process.exit(0);
}
const name = localSnapshotName();
mkdirSync(dir, { recursive: true });
for (const file of readdirSync(dir)) if (file !== name) rmSync(join(dir, file));
const started = Date.now();
const bytes = await buildLocalSnapshot();
writeFileSync(join(dir, name), bytes);
console.log(
  `[local-db] ${name}: ${(bytes.byteLength / 1e6).toFixed(1)} MB in ${Date.now() - started} ms`,
);
process.exit(0);
