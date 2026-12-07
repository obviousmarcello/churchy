/**
 * DB adapter of module `songs` (`SongRepo`, SDD §24.2, D-64): the song library, the hymnal
 * catalog and the arrangements. Internal data: anonymous contexts get empty results.
 *
 * `songs` and `arrangements` are the music module's tables (ADR-20): the music module reads and
 * writes them through supabase-js, this adapter through `churchy_app`; both are scoped by the same
 * `tenant_isolation` policy and CHECK constraints, so a row written on either side is valid on
 * the other. The arrangement's key, tempo, time signature and duration are generated columns.
 *
 * Hymnals are a catalog table: `tenant_id` null rows (the platform's hymnal names) are visible to
 * every tenant and read-only; a tenant's own songbooks are its own. `song_hymnal_refs` has no
 * composite FK to `hymnals`, so the adapter checks that every referenced hymnal is visible.
 *
 * Deleting a song cascades to its arrangements and hymnal refs; attachments (polymorphic owner,
 * no FK) are removed with it. A song or arrangement that a plan item or a setlist still uses is a
 * `CONFLICT`.
 */
import {
  ArrangementInputSchema,
  HymnalInputSchema,
  SongInputSchema,
  conflict,
  foldForSearch,
  parseInput,
  validationError,
  type Arrangement,
  type Hymnal,
  type Song,
  type SongHymnalRef,
  type SongQuery,
  type SongRepo,
} from "@churchy/contracts";
import { and, asc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client";
import { arrangements, attachments, hymnals, songHymnalRefs, songs } from "../schema";
import { asUuid, expectRow, isoInstant, requireUuid, type DbAdapterBase } from "./base";
import { isPgState, requireUuids, staffRead } from "./shared";

type SongRow = typeof songs.$inferSelect;
type ArrangementRow = typeof arrangements.$inferSelect;
type HymnalRow = typeof hymnals.$inferSelect;

const HYMNAL_REF_QUERY = /^(.+?)\s+(\d{1,4}[a-zA-Z]?)$/;
const likeLiteral = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);
const folded = (value: SQL | SQL.Aliased | typeof songs.title) =>
  sql`lower(public.hu_unaccent(${value}))`;

function toSong(row: SongRow, hymnalRefs: SongHymnalRef[]): Song {
  return {
    id: row.id,
    tenantId: row.tenantId,
    title: row.title,
    artist: row.artist,
    tags: row.tags,
    copyright: row.copyright,
    songbook: row.songbook,
    authors: row.authors,
    originalTitle: row.originalTitle,
    translator: row.translator,
    rightsStatus: row.rightsStatus as Song["rightsStatus"], // CHECK constraint = the contract enum
    rightsNote: row.rightsNote,
    hymnalRefs,
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

function toArrangement(row: ArrangementRow): Arrangement {
  return {
    id: row.id,
    tenantId: row.tenantId,
    songId: row.songId,
    name: row.name,
    chordpro: row.chordpro,
    sectionOrder: row.sectionOrder,
    isDefault: row.isDefault,
    projectionThemeId: row.projectionThemeId,
    musicalKey: row.musicalKey,
    tempoBpm: row.tempoBpm,
    timeSignature: row.timeSignature,
    durationSeconds: row.durationSeconds,
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

function toHymnal(row: HymnalRow): Hymnal {
  return {
    id: row.id,
    tenantId: row.tenantId,
    abbreviation: row.abbreviation,
    name: row.name,
    denomination: row.denomination as Hymnal["denomination"],
  };
}

/** Visible hymnals: the platform catalog plus the tenant's own songbooks. */
const visibleHymnal = (tenantId: string) =>
  or(isNull(hymnals.tenantId), eq(hymnals.tenantId, tenantId));

export function dbSongs(base: DbAdapterBase): SongRepo {
  /** The hymnal refs of `songIds`, grouped by song and ordered by hymnal and number. */
  const refsOf = async (
    tx: Tx,
    tenantId: string,
    songIds: readonly string[],
  ): Promise<Map<string, SongHymnalRef[]>> => {
    const grouped = new Map<string, SongHymnalRef[]>();
    if (songIds.length === 0) return grouped;
    const rows = await tx
      .select()
      .from(songHymnalRefs)
      .where(
        and(eq(songHymnalRefs.tenantId, tenantId), inArray(songHymnalRefs.songId, [...songIds])),
      )
      .orderBy(asc(songHymnalRefs.hymnalId), asc(songHymnalRefs.number));
    for (const r of rows) {
      const list = grouped.get(r.songId) ?? [];
      list.push({ hymnalId: r.hymnalId, number: r.number, versesNote: r.versesNote });
      grouped.set(r.songId, list);
    }
    return grouped;
  };

  const withRefs = async (tx: Tx, tenantId: string, rows: SongRow[]): Promise<Song[]> => {
    const refs = await refsOf(
      tx,
      tenantId,
      rows.map((r) => r.id),
    );
    return rows.map((r) => toSong(r, refs.get(r.id) ?? []));
  };

  /** The tenant's song, locked for the rest of the transaction; NOT_FOUND otherwise. */
  const lockSong = async (tx: Tx, tenantId: string, id: string): Promise<SongRow> => {
    const uuid = requireUuid(id, "Song");
    return expectRow(
      await tx
        .select()
        .from(songs)
        .where(and(eq(songs.tenantId, tenantId), eq(songs.id, uuid)))
        .for("update"),
      "Song",
      id,
    );
  };

  return {
    listHymnals(ctx) {
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        const rows = await tx
          .select()
          .from(hymnals)
          .where(visibleHymnal(tenantId))
          .orderBy(sql`${hymnals.abbreviation} collate "hu-HU-x-icu"`, asc(hymnals.id));
        return rows.map(toHymnal);
      });
    },
    upsertHymnal(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(HymnalInputSchema, input);
        if (id === undefined) {
          const rows = await tx
            .insert(hymnals)
            .values({ ...data, tenantId })
            .returning();
          return toHymnal(expectRow(rows, "Hymnal", "new"));
        }
        // Platform rows (tenant_id null) and other tenants' songbooks never match: NOT_FOUND.
        const uuid = requireUuid(id, "Hymnal");
        const rows = await tx
          .update(hymnals)
          .set(data)
          .where(and(eq(hymnals.tenantId, tenantId), eq(hymnals.id, uuid)))
          .returning();
        return toHymnal(expectRow(rows, "Hymnal", id));
      });
    },

    search(ctx, query: SongQuery = {}) {
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        const where: SQL[] = [eq(songs.tenantId, tenantId)];
        const text = query.query?.trim() ?? "";
        const needle = foldForSearch(text);
        if (needle !== "") {
          const pattern = `%${likeLiteral(needle)}%`;
          const alternatives: SQL[] = [
            sql`${folded(songs.title)} like ${pattern}`,
            sql`${folded(sql`coalesce(${songs.artist}, '')`)} like ${pattern}`,
          ];
          const ref = HYMNAL_REF_QUERY.exec(text);
          if (ref !== null) {
            // "RÉ 42": the abbreviation of a visible hymnal and the number, both case/accent-blind
            alternatives.push(sql`exists (
              select 1 from song_hymnal_refs r join hymnals h on h.id = r.hymnal_id
              where r.tenant_id = ${tenantId} and r.song_id = ${songs.id}
                and (h.tenant_id is null or h.tenant_id = ${tenantId})
                and lower(public.hu_unaccent(h.abbreviation)) = ${foldForSearch(ref[1]!)}
                and lower(r.number) = ${ref[2]!.toLowerCase()})`);
          }
          where.push(sql`(${sql.join(alternatives, sql` or `)})`);
        }
        if (query.tag !== undefined) {
          where.push(
            sql`exists (select 1 from unnest(${songs.tags}) t where lower(t) = ${query.tag.toLowerCase()})`,
          );
        }
        const rows = await tx
          .select()
          .from(songs)
          .where(and(...where))
          .orderBy(asc(songs.title), asc(songs.id));
        return withRefs(tx, tenantId, rows);
      });
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return staffRead(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const rows = await tx
          .select()
          .from(songs)
          .where(and(eq(songs.tenantId, tenantId), eq(songs.id, uuid)));
        return (await withRefs(tx, tenantId, rows))[0] ?? null;
      });
    },
    upsert(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, hymnalRefs, ...data } = parseInput(SongInputSchema, input);
        // every referenced hymnal must be visible to the tenant (the FK alone would admit others')
        const hymnalIds = requireUuids(
          hymnalRefs.map((r) => r.hymnalId),
          "Hymnal",
        );
        if (hymnalIds.length > 0) {
          const found = await tx
            .select({ id: hymnals.id })
            .from(hymnals)
            .where(and(visibleHymnal(tenantId), inArray(hymnals.id, hymnalIds)));
          if (found.length !== hymnalIds.length) expectRow([], "Hymnal", hymnalIds.join(","));
        }
        let row: SongRow;
        if (id === undefined) {
          row = expectRow(
            await tx
              .insert(songs)
              .values({ ...data, tenantId })
              .returning(),
            "Song",
            "new",
          );
        } else {
          const uuid = requireUuid(id, "Song");
          row = expectRow(
            await tx
              .update(songs)
              .set(data)
              .where(and(eq(songs.tenantId, tenantId), eq(songs.id, uuid)))
              .returning(),
            "Song",
            id,
          );
          await tx
            .delete(songHymnalRefs)
            .where(and(eq(songHymnalRefs.tenantId, tenantId), eq(songHymnalRefs.songId, row.id)));
        }
        if (hymnalRefs.length > 0) {
          await tx
            .insert(songHymnalRefs)
            .values(
              hymnalRefs.map((r) => ({
                tenantId,
                songId: row.id,
                hymnalId: requireUuid(r.hymnalId, "Hymnal"),
                number: r.number,
                versesNote: r.versesNote,
              })),
            )
            .onConflictDoNothing();
        }
        return (await withRefs(tx, tenantId, [row]))[0]!;
      });
    },
    delete(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const song = await lockSong(tx, tenantId, id);
        const owned = await tx
          .select({ id: arrangements.id })
          .from(arrangements)
          .where(and(eq(arrangements.tenantId, tenantId), eq(arrangements.songId, song.id)));
        try {
          // a savepoint: the failed delete must not abort the rest of the transaction
          await tx.transaction(async (inner) => {
            await inner
              .delete(songs)
              .where(and(eq(songs.tenantId, tenantId), eq(songs.id, song.id)));
          });
        } catch (error) {
          if (isPgState(error, "23503")) {
            throw conflict("The song is used by a plan or a setlist; remove it there first");
          }
          throw error;
        }
        // attachments have a polymorphic owner (no FK): remove the song's and its arrangements'
        await tx.delete(attachments).where(
          and(
            eq(attachments.tenantId, tenantId),
            or(
              and(eq(attachments.ownerType, "song"), eq(attachments.ownerId, song.id)),
              owned.length === 0
                ? undefined
                : and(
                    eq(attachments.ownerType, "arrangement"),
                    inArray(
                      attachments.ownerId,
                      owned.map((a) => a.id),
                    ),
                  ),
            ),
          ),
        );
      });
    },

    listArrangements(ctx, songId) {
      const uuid = asUuid(songId);
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        if (uuid === null) return [];
        const rows = await tx
          .select()
          .from(arrangements)
          .where(and(eq(arrangements.tenantId, tenantId), eq(arrangements.songId, uuid)))
          .orderBy(asc(arrangements.name), asc(arrangements.id));
        return rows.map(toArrangement);
      });
    },
    upsertArrangement(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(ArrangementInputSchema, input);
        const songId = requireUuid(data.songId, "Song");
        const values = {
          name: data.name,
          chordpro: data.chordpro,
          sectionOrder: data.sectionOrder,
          isDefault: data.isDefault,
          projectionThemeId:
            data.projectionThemeId === null
              ? null
              : requireUuid(data.projectionThemeId, "ProjectionTheme"),
        };
        await lockSong(tx, tenantId, songId);
        // one default arrangement per song (unique index): the new default replaces the old one
        const unsetOtherDefaults = async (keep: string | null) => {
          if (!data.isDefault) return;
          await tx
            .update(arrangements)
            .set({ isDefault: false })
            .where(
              and(
                eq(arrangements.tenantId, tenantId),
                eq(arrangements.songId, songId),
                eq(arrangements.isDefault, true),
                keep === null ? undefined : sql`${arrangements.id} <> ${keep}`,
              ),
            );
        };
        if (id === undefined) {
          await unsetOtherDefaults(null);
          const rows = await tx
            .insert(arrangements)
            .values({ ...values, tenantId, songId })
            .returning();
          return toArrangement(expectRow(rows, "Arrangement", "new"));
        }
        const uuid = requireUuid(id, "Arrangement");
        const existing = expectRow(
          await tx
            .select({ songId: arrangements.songId })
            .from(arrangements)
            .where(and(eq(arrangements.tenantId, tenantId), eq(arrangements.id, uuid)))
            .for("update"),
          "Arrangement",
          id,
        );
        if (existing.songId !== songId) {
          throw validationError([
            { path: ["songId"], message: "An arrangement cannot move to another song" },
          ]);
        }
        await unsetOtherDefaults(uuid);
        const rows = await tx
          .update(arrangements)
          .set(values)
          .where(and(eq(arrangements.tenantId, tenantId), eq(arrangements.id, uuid)))
          .returning();
        return toArrangement(expectRow(rows, "Arrangement", id));
      });
    },
    deleteArrangement(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, "Arrangement");
        expectRow(
          await tx
            .select({ id: arrangements.id })
            .from(arrangements)
            .where(and(eq(arrangements.tenantId, tenantId), eq(arrangements.id, uuid)))
            .for("update"),
          "Arrangement",
          id,
        );
        try {
          await tx.transaction(async (inner) => {
            await inner
              .delete(arrangements)
              .where(and(eq(arrangements.tenantId, tenantId), eq(arrangements.id, uuid)));
          });
        } catch (error) {
          // 23503: a plan item or setlist item uses it; P0001: the only arrangement of a music file
          if (isPgState(error, "23503", "P0001")) {
            throw conflict("The arrangement is still in use; remove it from plans and files first");
          }
          throw error;
        }
        await tx
          .delete(attachments)
          .where(
            and(
              eq(attachments.tenantId, tenantId),
              eq(attachments.ownerType, "arrangement"),
              eq(attachments.ownerId, uuid),
            ),
          );
      });
    },
  };
}
