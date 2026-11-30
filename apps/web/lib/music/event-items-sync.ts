// The save protocol of the items of an event, without React: what the items editor
// (`app/munkater/esemenyek/editor/items-form.tsx`) does between the rows on the screen and
// `set_event_items()` on the server.
//
// The engine knows the items that the server has (the base) and the rows here. A save sends the
// rows with the setlist of the base; when the event has another setlist now (another user saved
// first), the server answers `changed` with its items, the engine merges (`mergeItems`) and tries
// again. New items of the server (a page refresh, a realtime change) merge with the changes here
// that are not saved yet, and wait for the end of a drag. One save runs at a time.
//
// The ports (`save`, `currentSetlistId`) and the callbacks are given by the caller, so the
// protocol is unit-tested without a browser or a server (`event-items-sync.test.ts`).
import { normalizeBlocks } from "./event-blocks";
import { mergeItems, type MergeConflict, type MergeItem } from "./event-items-merge";

export type SyncRow = MergeItem & { blockKey?: string | null };

/** Items of the server: the setlist of the event (null: no items) and its rows. */
export type SavedItems<Row> = { setlistId: string | null; rows: Row[] };

/** The answer of a save (`set_event_items()`), with rows for `changed`. */
export type SaveOutcome<Row> =
  | { status: "saved"; setlistId: string | null }
  | { status: "changed"; setlistId: string | null; rows: Row[] }
  | { status: "error"; message: string };

export type SyncStatus =
  | { kind: "saving" }
  | { kind: "saved" }
  /** `tooManyTries`: each try met a newer change of another user. */
  | { kind: "error"; reason: "tooManyTries" | "connection" }
  | { kind: "error"; reason: "server"; message: string };

export interface EventItemsSyncOptions<Row extends SyncRow> {
  /** The items on the server when the editor opens. */
  saved: SavedItems<Row>;
  /** Equal for two lists that save the same (e.g. the JSON of their save inputs). */
  key: (rows: readonly Row[]) => string;
  /** Saves `rows` over `base` (port: the server action). May throw on a connection error. */
  save: (rows: Row[], base: SavedItems<Row>) => Promise<SaveOutcome<Row>>;
  /**
   * The setlist that the event has now (port): tells an old answer from "all items removed".
   * Undefined when it is not known (denied, failed): the items here stay.
   */
  currentSetlistId: () => Promise<string | null | undefined>;
  /** The rows changed by a merge: show them. */
  onRows: (rows: Row[]) => void;
  /** A merge kept or dropped a change here that met a change of another user. */
  onConflicts: (conflicts: MergeConflict<Row>[]) => void;
  onStatus: (status: SyncStatus) => void;
  /** Saves of one change, each after a merge, before the engine gives up. */
  maxTries?: number;
}

export interface EventItemsSync<Row> {
  /** The rows after a change here. */
  edit(rows: Row[]): void;
  /** Items of the server. Returns a cancel for a check that is still running. */
  receive(saved: SavedItems<Row>): () => void;
  /** Saves the rows now, or gives the running save. True when the items are saved. */
  flush(): Promise<boolean>;
  /** New items of the server wait during a drag: rows must not move under the pointer. */
  setDragging(dragging: boolean): void;
  /** A save runs. */
  saving(): boolean;
  /** The rows here differ from the server's items (not saved yet). */
  changed(): boolean;
  /** A save runs, or the rows are not saved yet. */
  pending(): boolean;
}

export const DEFAULT_SAVE_TRIES = 5;

export function createEventItemsSync<Row extends SyncRow>(
  options: EventItemsSyncOptions<Row>,
): EventItemsSync<Row> {
  const { key, maxTries = DEFAULT_SAVE_TRIES } = options;
  let base = options.saved;
  let rows = options.saved.rows;
  /** The setlists known here: an answer with one of them is older than the base. */
  const seen = new Set([base.setlistId]);
  let running: Promise<boolean> | null = null;
  let dragging = false;
  let waiting: SavedItems<Row> | null = null;
  /** Increases with each `receive`: a check for an older one is dropped. */
  let receipt = 0;

  function merge(theirs: SavedItems<Row>) {
    const result = mergeItems(base.rows, rows, theirs.rows);
    // Two moves can take items of a block apart: one run keeps the block, as on the server.
    const items = normalizeBlocks(result.items);
    base = theirs;
    seen.add(theirs.setlistId);
    if (JSON.stringify(items) !== JSON.stringify(rows)) {
      rows = items;
      options.onRows(items);
    }
    if (result.conflicts.length > 0) options.onConflicts(result.conflicts);
  }

  function take(theirs: SavedItems<Row>) {
    if (dragging) waiting = theirs;
    else merge(theirs);
  }

  async function save(): Promise<boolean> {
    options.onStatus({ kind: "saving" });
    try {
      for (let tries = 0; ; tries++) {
        const sending = rows;
        if (key(sending) === key(base.rows)) break;
        if (tries >= maxTries) {
          options.onStatus({ kind: "error", reason: "tooManyTries" });
          return false;
        }
        const result = await options.save(sending, base);
        if (result.status === "error") {
          options.onStatus({ kind: "error", reason: "server", message: result.message });
          return false;
        }
        if (result.status === "saved") {
          base = { setlistId: result.setlistId, rows: sending };
          seen.add(result.setlistId);
        } else {
          merge({ setlistId: result.setlistId, rows: result.rows });
        }
      }
      options.onStatus({ kind: "saved" });
      return true;
    } catch {
      options.onStatus({ kind: "error", reason: "connection" });
      return false;
    }
  }

  return {
    edit(next) {
      rows = next;
    },

    receive(incoming) {
      const mine = ++receipt;
      const none = () => {};
      if (incoming.setlistId === base.setlistId && key(incoming.rows) === key(base.rows)) {
        return none;
      }
      if (incoming.setlistId === base.setlistId || !seen.has(incoming.setlistId)) {
        take(incoming);
        return none;
      }
      // An answer from before a save here: the rows here are newer.
      if (incoming.setlistId !== null) return none;
      // No items: an answer from before a save here, or a remove of all items after it. Null is
      // the same each time, so the server tells which.
      const before = base.setlistId;
      let current = true;
      void options.currentSetlistId().then(
        (setlistId) => {
          if (current && receipt === mine && setlistId === null && base.setlistId === before) {
            take(incoming);
          }
        },
        () => {},
      );
      return () => {
        current = false;
      };
    },

    flush() {
      if (running) return running;
      const run = save();
      running = run;
      // Runs after the line above, also when the save ends without a request.
      void run.finally(() => {
        running = null;
      });
      return run;
    },

    setDragging(value) {
      dragging = value;
      const next = waiting;
      if (value || !next) return;
      waiting = null;
      merge(next);
    },

    saving: () => running !== null,

    changed: () => key(rows) !== key(base.rows),

    pending: () => running !== null || key(rows) !== key(base.rows),
  };
}
