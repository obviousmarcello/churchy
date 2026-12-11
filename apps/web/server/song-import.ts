import "server-only";

import {
  foldForSearch,
  isContractError,
  type Ctx,
  type Repositories,
  type Song,
  type SongHymnalRef,
  type SongInput,
} from "@churchy/contracts";
import { parseSongImport, type ImportReference } from "@/lib/worship/song-import/parse";
import type {
  Decision,
  ParsedRow,
  SongImportPreview,
} from "@/lib/worship/song-import/types";

/**
 * Song CSV import (D-64 AC3). Target stack: the contracts `SongRepo` — the only place that
 * knows songbook refs (`hymnalRefs`, `listHymnals`/`upsertHymnal`) and the arrangements the
 * plan editor reads. The music module's own models (`server/music/models/songs.ts`, ADR-20)
 * have no hymnal refs: they hold only the free-text `songbook`, and the music role has no grant
 * on `hymnals`. In the DB adapter both stacks read and write the same `songs` / `arrangements`
 * tables (`packages/db/src/adapter/songs.ts`), so imported songs show up in `/munkater/enektar`.
 *
 * `SongRepo` has no bulk or transactional write: every `upsert` is its own transaction, so the
 * import is not all-or-nothing. It validates everything first (`parseSongImport`) and reports
 * the result per row.
 */

const BATCH = 50;

export type RowOutcome = "created" | "updated" | "skipped" | "failed";

export type SongImportRowResult = {
  line: number;
  title: string;
  outcome: RowOutcome;
  /** Why a row failed: `notFound`, `conflict`, `invalid` or `unknown`; never free text. */
  reason?: "notFound" | "conflict" | "invalid" | "unknown";
};

export type SongImportSummary = {
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  newHymnals: string[];
  /** Skipped and failed rows with their line; created and updated ones are only counted. */
  details: SongImportRowResult[];
};

export async function loadImportReference(
  repos: Repositories,
  ctx: Ctx,
): Promise<ImportReference> {
  const [hymnals, songs] = await Promise.all([
    repos.songs.listHymnals(ctx),
    repos.songs.search(ctx),
  ]);
  return { hymnals, songs };
}

export async function previewSongImport(
  repos: Repositories,
  ctx: Ctx,
  bytes: Uint8Array,
): Promise<SongImportPreview> {
  return parseSongImport(bytes, await loadImportReference(repos, ctx)).preview;
}

const failureReason = (error: unknown): NonNullable<SongImportRowResult["reason"]> => {
  if (isContractError(error, "NOT_FOUND")) return "notFound";
  if (isContractError(error, "CONFLICT")) return "conflict";
  if (isContractError(error)) return "invalid";
  return "unknown";
};

const refId = (r: SongHymnalRef) => `${r.hymnalId}:${r.number.toLowerCase()}`;

/** An update keeps what the CSV leaves empty: CSV values win, tags and refs are merged. */
function mergeUpdate(existing: Song, row: SongInput): SongInput {
  const tags = [...existing.tags];
  for (const tag of row.tags ?? []) {
    if (!tags.some((t) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }
  const refs = [...existing.hymnalRefs];
  for (const ref of row.hymnalRefs ?? []) {
    if (!refs.some((r) => refId(r) === refId({ ...ref, versesNote: null }))) {
      refs.push({ hymnalId: ref.hymnalId, number: ref.number, versesNote: ref.versesNote ?? null });
    }
  }
  return {
    id: existing.id,
    title: row.title,
    artist: row.artist ?? existing.artist,
    tags: tags.slice(0, 10),
    copyright: row.copyright ?? existing.copyright,
    songbook: existing.songbook,
    authors: row.authors ?? existing.authors,
    originalTitle: row.originalTitle ?? existing.originalTitle,
    translator: row.translator ?? existing.translator,
    rightsStatus:
      row.rightsStatus && row.rightsStatus !== "unknown" ? row.rightsStatus : existing.rightsStatus,
    rightsNote: row.rightsNote ?? existing.rightsNote,
    hymnalRefs: refs,
  };
}

/**
 * Writes the confirmed import. `decisions` maps a file line to what the user chose; lines
 * without a decision use the preview's default (skip errors and duplicates, create the rest).
 * The file is parsed again here: nothing the client sends but the decisions is trusted.
 */
export async function runSongImport(
  repos: Repositories,
  ctx: Ctx,
  bytes: Uint8Array,
  decisions: ReadonlyMap<number, Decision>,
  arrangementName: string,
): Promise<SongImportSummary> {
  const reference = await loadImportReference(repos, ctx);
  const { rows } = parseSongImport(bytes, reference);
  const byId = new Map<string, Song>(reference.songs.map((s) => [s.id, s]));
  const summary: SongImportSummary = {
    created: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    newHymnals: [],
    details: [],
  };

  const chosen = (row: ParsedRow): Decision => {
    if (row.input === null) return "skip";
    const wanted = decisions.get(row.line) ?? row.preview.defaultDecision;
    // "update" needs a song to update.
    if (wanted === "update" && row.preview.duplicate === null) return "skip";
    return wanted;
  };

  const todo = rows.filter((r) => chosen(r) !== "skip");
  for (const row of rows) {
    if (!todo.includes(row)) {
      summary.skipped += 1;
      summary.details.push({ line: row.line, title: row.preview.title, outcome: "skipped" });
    }
  }

  // Songbooks that do not exist yet: created once, only when a row that is written needs them.
  const hymnalIds = new Map<string, string>(); // folded abbreviation → id
  const needed = new Map<string, string>();
  for (const row of todo) {
    if (row.pendingRef) {
      needed.set(foldForSearch(row.pendingRef.abbreviation), row.pendingRef.abbreviation);
    }
  }
  for (const [folded, abbreviation] of needed) {
    try {
      const hymnal = await repos.songs.upsertHymnal(ctx, {
        abbreviation,
        name: abbreviation,
        denomination: null,
      });
      hymnalIds.set(folded, hymnal.id);
      summary.newHymnals.push(abbreviation);
    } catch {
      // The rows that need it fail below with a clear reason.
    }
  }

  for (let start = 0; start < todo.length; start += BATCH) {
    for (const row of todo.slice(start, start + BATCH)) {
      const title = row.preview.title;
      try {
        const input: SongInput = { ...row.input!, hymnalRefs: [...(row.input!.hymnalRefs ?? [])] };
        if (row.pendingRef) {
          const id = hymnalIds.get(foldForSearch(row.pendingRef.abbreviation));
          if (id === undefined) {
            summary.failed += 1;
            summary.details.push({ line: row.line, title, outcome: "failed", reason: "invalid" });
            continue;
          }
          input.hymnalRefs!.push({ hymnalId: id, number: row.pendingRef.number, versesNote: null });
        }
        const decision = chosen(row);
        const target =
          decision === "update" ? byId.get(row.preview.duplicate!.songId) : undefined;
        if (decision === "update" && target === undefined) {
          summary.failed += 1;
          summary.details.push({ line: row.line, title, outcome: "failed", reason: "notFound" });
          continue;
        }
        const song = await repos.songs.upsert(ctx, target ? mergeUpdate(target, input) : input);
        byId.set(song.id, song);
        if (row.chordpro !== null) {
          const hasArrangement =
            target !== undefined && (await repos.songs.listArrangements(ctx, song.id)).length > 0;
          if (!hasArrangement) {
            await repos.songs.upsertArrangement(ctx, {
              songId: song.id,
              name: arrangementName,
              chordpro: row.chordpro,
              isDefault: true,
            });
          }
        }
        if (target) summary.updated += 1;
        else summary.created += 1;
      } catch (error) {
        summary.failed += 1;
        summary.details.push({
          line: row.line,
          title,
          outcome: "failed",
          reason: failureReason(error),
        });
      }
    }
  }
  summary.details.sort((a, b) => a.line - b.line);
  return summary;
}
