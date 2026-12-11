import { foldForSearch, type Song } from "@churchy/contracts";
import type { DuplicateInfo, DuplicateReason } from "./types";

/** Title for comparison: accents, case, punctuation and spacing ignored. */
export const foldTitle = (title: string): string =>
  foldForSearch(title)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** `<hymnal key>:<number>` of a songbook ref, lower case. */
export const refKey = (hymnalKey: string, number: string): string =>
  `${hymnalKey}:${number.toLowerCase()}`;

export type Comparable = { title: string; refs: ReadonlySet<string> };

/**
 * Whether two songs are the same one: they share a hymnal number (`RÉ 42`), or they have the same
 * folded title and their hymnal refs do not tell them apart (one side has none, or they share
 * one). The same title in two different songbooks stays two songs.
 */
export function sameSong(a: Comparable, b: Comparable): DuplicateReason | null {
  const sharedRef = [...a.refs].some((r) => b.refs.has(r));
  const sameTitle = foldTitle(a.title) === foldTitle(b.title) && foldTitle(a.title) !== "";
  if (sharedRef && sameTitle) return "titleAndNumber";
  if (sharedRef) return "hymnalNumber";
  if (sameTitle && (a.refs.size === 0 || b.refs.size === 0)) return "title";
  return null;
}

export type ExistingIndex = { song: Song; comparable: Comparable }[];

export function indexExisting(songs: readonly Song[]): ExistingIndex {
  return songs.map((song) => ({
    song,
    comparable: {
      title: song.title,
      refs: new Set(song.hymnalRefs.map((r) => refKey(r.hymnalId, r.number))),
    },
  }));
}

/** The existing song a row duplicates (the strongest reason wins), or null. */
export function findDuplicate(row: Comparable, existing: ExistingIndex): DuplicateInfo | null {
  const rank: Record<DuplicateReason, number> = { titleAndNumber: 3, hymnalNumber: 2, title: 1 };
  let best: DuplicateInfo | null = null;
  for (const { song, comparable } of existing) {
    const reason = sameSong(row, comparable);
    if (reason !== null && (best === null || rank[reason] > rank[best.reason])) {
      best = { songId: song.id, title: song.title, reason };
    }
  }
  return best;
}
