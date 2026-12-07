import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  SNAPSHOT_DIR_ENV,
  buildLocalSnapshot,
  localSnapshotName,
  openMigratedLocal,
} from "./snapshot";

const dir = mkdtempSync(join(tmpdir(), "local-db-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const SORT = `select w from unnest(array['zsák','cukor','csiga','ágy','őz','oszlop']) w order by w collate "hu-HU-x-icu"`;
const sorted = async (db: Awaited<ReturnType<typeof openMigratedLocal>>) =>
  (await db.query<{ w: string }>(SORT)).rows.map((r) => r.w);

const tables = async (db: Awaited<ReturnType<typeof openMigratedLocal>>) =>
  Number(
    (
      await db.query<{ n: number }>(
        `select count(*)::int as n from pg_tables where schemaname = 'public'`,
      )
    ).rows[0]!.n,
  );

describe("local database snapshot", () => {
  it("names the snapshot after the migrations", () => {
    expect(localSnapshotName()).toMatch(/^schema-[0-9a-f]{16}\.tgz$/);
    expect(localSnapshotName()).toBe(localSnapshotName());
  });

  it("opens the same schema from the snapshot as by migrating", async () => {
    const migrated = await openMigratedLocal({});
    const expected = await tables(migrated);
    const order = await sorted(migrated);
    await migrated.close();
    expect(expected).toBeGreaterThan(50);

    writeFileSync(join(dir, localSnapshotName()), await buildLocalSnapshot());
    const loaded = await openMigratedLocal({ [SNAPSHOT_DIR_ENV]: dir });
    expect(await tables(loaded)).toBe(expected);
    // The collation of the migrations is in the snapshot too.
    expect(await sorted(loaded)).toEqual(order);
    await loaded.close();
  }, 120_000);

  it("migrates when the snapshot is unreadable", async () => {
    const bad = mkdtempSync(join(tmpdir(), "local-db-bad-"));
    writeFileSync(join(bad, localSnapshotName()), "not a snapshot");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = await openMigratedLocal({ [SNAPSHOT_DIR_ENV]: bad });
    expect(await tables(db)).toBeGreaterThan(50);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    await db.close();
    rmSync(bad, { recursive: true, force: true });
  }, 120_000);
});
