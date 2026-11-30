import { describe, expect, it, vi } from "vitest";
import {
  createEventItemsSync,
  type SaveOutcome,
  type SavedItems,
  type SyncStatus,
} from "./event-items-sync";

type Row = { key: string; title: string; blockKey?: string | null };
const row = (key: string, title = key): Row => ({ key, title });

/** An engine with a scripted server: `answers` are the outcomes of the saves, in order. */
function setup(saved: SavedItems<Row>, answers: (SaveOutcome<Row> | Error)[] = []) {
  const sent: { rows: Row[]; base: string | null }[] = [];
  const shown: Row[][] = [];
  const conflicts: unknown[] = [];
  const statuses: SyncStatus[] = [];
  let setlistNow: string | null | undefined = null;
  const sync = createEventItemsSync<Row>({
    saved,
    key: (rows) => JSON.stringify(rows),
    save: async (rows, base) => {
      sent.push({ rows, base: base.setlistId });
      const answer = answers.shift() ?? { status: "saved", setlistId: `s${sent.length + 1}` };
      if (answer instanceof Error) throw answer;
      return answer;
    },
    currentSetlistId: async () => setlistNow,
    onRows: (rows) => shown.push(rows),
    onConflicts: (list) => conflicts.push(...list),
    onStatus: (status) => statuses.push(status),
  });
  return {
    sync,
    sent,
    shown,
    conflicts,
    statuses,
    setSetlistNow: (id: string | null | undefined) => (setlistNow = id),
  };
}

const flushPromises = () => new Promise((resolve) => setTimeout(resolve));

describe("event items sync: saving", () => {
  it("does not save rows that match the server", async () => {
    const t = setup({ setlistId: "s1", rows: [row("a")] });
    expect(await t.sync.flush()).toBe(true);
    expect(t.sent).toEqual([]);
    expect(t.statuses.at(-1)).toEqual({ kind: "saved" });
  });

  it("saves a change over the known setlist, which becomes the new base", async () => {
    const t = setup({ setlistId: "s1", rows: [row("a")] }, [{ status: "saved", setlistId: "s2" }]);
    t.sync.edit([row("a"), row("b")]);
    expect(t.sync.pending()).toBe(true);
    expect(await t.sync.flush()).toBe(true);
    expect(t.sent).toEqual([{ rows: [row("a"), row("b")], base: "s1" }]);
    expect(t.sync.pending()).toBe(false);
    expect(t.sync.changed()).toBe(false);
  });

  it("merges with the items of another user on `changed` and saves again", async () => {
    const t = setup({ setlistId: "s1", rows: [row("a")] }, [
      { status: "changed", setlistId: "s2", rows: [row("a"), row("theirs")] },
      { status: "saved", setlistId: "s3" },
    ]);
    t.sync.edit([row("a"), row("mine")]);
    expect(await t.sync.flush()).toBe(true);
    expect(t.sent.map((s) => s.base)).toEqual(["s1", "s2"]);
    const merged = t.sent[1]!.rows.map((r) => r.key);
    expect(merged).toEqual(expect.arrayContaining(["a", "mine", "theirs"]));
    expect(t.shown.at(-1)?.map((r) => r.key)).toEqual(merged);
  });

  it("reports the conflicts of a merge", async () => {
    const t = setup({ setlistId: "s1", rows: [row("a", "Old")] }, [
      { status: "changed", setlistId: "s2", rows: [] },
      { status: "saved", setlistId: "s3" },
    ]);
    t.sync.edit([row("a", "Mine")]);
    await t.sync.flush();
    expect(t.conflicts).toEqual([{ kind: "removed", item: row("a", "Mine") }]);
  });

  it("gives up after the save tries, each meeting a newer change", async () => {
    const changed = (n: number): SaveOutcome<Row> => ({
      status: "changed",
      setlistId: `x${n}`,
      rows: [row(`theirs${n}`)],
    });
    const t = setup(
      { setlistId: "s1", rows: [] },
      [1, 2, 3, 4, 5].map((n) => changed(n)),
    );
    t.sync.edit([row("mine")]);
    expect(await t.sync.flush()).toBe(false);
    expect(t.sent).toHaveLength(5);
    expect(t.statuses.at(-1)).toEqual({ kind: "error", reason: "tooManyTries" });
  });

  it("reports a server error and a connection error", async () => {
    const t = setup({ setlistId: "s1", rows: [] }, [
      { status: "error", message: "Nem sikerült" },
      new Error("offline"),
    ]);
    t.sync.edit([row("a")]);
    expect(await t.sync.flush()).toBe(false);
    expect(t.statuses.at(-1)).toEqual({ kind: "error", reason: "server", message: "Nem sikerült" });
    expect(await t.sync.flush()).toBe(false);
    expect(t.statuses.at(-1)).toEqual({ kind: "error", reason: "connection" });
    expect(t.sync.pending()).toBe(true);
  });

  it("runs one save at a time and takes changes made during it in the same run", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const sent: string[][] = [];
    const sync = createEventItemsSync<Row>({
      saved: { setlistId: "s1", rows: [] },
      key: (rows) => JSON.stringify(rows),
      save: async (rows) => {
        sent.push(rows.map((r) => r.key));
        if (sent.length === 1) await gate;
        return { status: "saved", setlistId: `s${sent.length + 1}` };
      },
      currentSetlistId: async () => null,
      onRows: () => {},
      onConflicts: () => {},
      onStatus: () => {},
    });
    sync.edit([row("a")]);
    const first = sync.flush();
    sync.edit([row("a"), row("b")]);
    expect(sync.flush()).toBe(first);
    release();
    expect(await first).toBe(true);
    expect(sent).toEqual([["a"], ["a", "b"]]);
  });
});

describe("event items sync: receiving the server's items", () => {
  it("merges new items of another user with unsaved changes here", () => {
    const t = setup({ setlistId: "s1", rows: [row("a")] });
    t.sync.edit([row("a"), row("mine")]);
    t.sync.receive({ setlistId: "s9", rows: [row("a"), row("theirs")] });
    expect(t.shown.at(-1)?.map((r) => r.key)).toEqual(
      expect.arrayContaining(["a", "mine", "theirs"]),
    );
  });

  it("ignores an answer with a setlist from before a save here", async () => {
    const t = setup({ setlistId: "s1", rows: [row("a")] }, [{ status: "saved", setlistId: "s2" }]);
    t.sync.edit([row("a"), row("b")]);
    await t.sync.flush();
    t.sync.receive({ setlistId: "s1", rows: [row("a")] });
    expect(t.shown).toEqual([]);
    expect(t.sync.pending()).toBe(false);
  });

  it("asks the server whether empty items are old or a remove of all items", async () => {
    const t = setup({ setlistId: null, rows: [] }, [{ status: "saved", setlistId: "s2" }]);
    t.sync.edit([row("a")]);
    await t.sync.flush();

    // The event still has s2: the empty answer is from before the save.
    t.setSetlistNow("s2");
    t.sync.receive({ setlistId: null, rows: [] });
    await flushPromises();
    expect(t.shown).toEqual([]);

    // Another user removed all items: they go.
    t.setSetlistNow(null);
    t.sync.receive({ setlistId: null, rows: [] });
    await flushPromises();
    expect(t.shown.at(-1)).toEqual([]);
  });

  it("keeps the items when the server cannot tell (denied or failed read)", async () => {
    const t = setup({ setlistId: null, rows: [] }, [{ status: "saved", setlistId: "s2" }]);
    t.sync.edit([row("a")]);
    await t.sync.flush();
    t.setSetlistNow(undefined);
    t.sync.receive({ setlistId: null, rows: [] });
    await flushPromises();
    expect(t.shown).toEqual([]);
  });

  it("drops the check of an empty answer when it is cancelled", async () => {
    const t = setup({ setlistId: null, rows: [] }, [{ status: "saved", setlistId: "s2" }]);
    t.sync.edit([row("a")]);
    await t.sync.flush();
    const cancel = t.sync.receive({ setlistId: null, rows: [] });
    cancel();
    await flushPromises();
    expect(t.shown).toEqual([]);
  });

  it("holds new items during a drag and merges them at its end", () => {
    const t = setup({ setlistId: "s1", rows: [row("a")] });
    t.sync.setDragging(true);
    t.sync.receive({ setlistId: "s9", rows: [row("a"), row("theirs")] });
    expect(t.shown).toEqual([]);
    t.sync.setDragging(false);
    expect(t.shown.at(-1)?.map((r) => r.key)).toEqual(["a", "theirs"]);
  });

  it("does nothing when the server's items are the known ones", () => {
    const onRows = vi.fn();
    const sync = createEventItemsSync<Row>({
      saved: { setlistId: "s1", rows: [row("a")] },
      key: (rows) => JSON.stringify(rows),
      save: async () => ({ status: "saved", setlistId: "s2" }),
      currentSetlistId: async () => null,
      onRows,
      onConflicts: () => {},
      onStatus: () => {},
    });
    sync.receive({ setlistId: "s1", rows: [row("a")] });
    expect(onRows).not.toHaveBeenCalled();
  });
});
