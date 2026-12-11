import { foldForSearch, type SongRightsStatus } from "@churchy/contracts";

/**
 * Columns of the song CSV (D-64 AC3, SDD §24.2). The headers are Hungarian; the import also
 * accepts the aliases below, compared accent-, case- and punctuation-blind, in any order.
 *
 * The import targets the contracts `SongRepo` (see `server/song-import.ts`), so the columns map
 * to its song fields: `Cím` → title, `Eredeti cím` (also `Alternatív címek`) → originalTitle,
 * `Énekeskönyv` + `Szám` → a hymnal ref, `Témák` → tags, `CCLI-szám` / `Jogi megjegyzés` →
 * rightsNote. `Első sor`, `Hangnem` and `Tempó` belong to the song's default arrangement
 * (ChordPro directives), which the import creates when one of them is given.
 */
export const SONG_COLUMNS = [
  "title",
  "originalTitle",
  "artist",
  "authors",
  "translator",
  "hymnal",
  "number",
  "firstLine",
  "key",
  "tempo",
  "tags",
  "copyright",
  "rightsStatus",
  "ccli",
  "rightsNote",
] as const;
export type SongColumn = (typeof SONG_COLUMNS)[number];

/** Template headers, in order. */
export const COLUMN_HEADERS: Record<SongColumn, string> = {
  title: "Cím",
  originalTitle: "Eredeti cím",
  artist: "Előadó",
  authors: "Szerzők",
  translator: "Fordító",
  hymnal: "Énekeskönyv",
  number: "Szám",
  firstLine: "Első sor",
  key: "Hangnem",
  tempo: "Tempó",
  tags: "Témák",
  copyright: "Szerzői jog",
  rightsStatus: "Jogi státusz",
  ccli: "CCLI-szám",
  rightsNote: "Jogi megjegyzés",
};

/** Headers of the template as shown, in the order of `SONG_COLUMNS`. */
export const TEMPLATE_HEADERS: string[] = SONG_COLUMNS.map((c) => COLUMN_HEADERS[c]);

/** One fictitious example row of the template (no real song data). */
export const TEMPLATE_EXAMPLE: Record<SongColumn, string> = {
  title: "Mintaének a példatárból",
  originalTitle: "Sample hymn",
  artist: "",
  authors: "Minta Szerző; Példa Fordító",
  translator: "Példa Fordító",
  hymnal: "RÉ",
  number: "999",
  firstLine: "Ez egy példasor, cseréld le a sajátodra",
  key: "G",
  tempo: "80",
  tags: "advent|példa",
  copyright: "",
  rightsStatus: "közkincs",
  ccli: "",
  rightsNote: "Csak minta, nem valódi ének",
};

const norm = (s: string): string => foldForSearch(s).replace(/[^\p{L}\p{N}]+/gu, "");

const ALIASES: Record<SongColumn, string[]> = {
  title: ["cim", "enekcim", "enekneve", "title"],
  originalTitle: ["eredetiCim", "alternativcimek", "alternativcim", "masikcim", "originaltitle"],
  artist: ["eloado", "artist"],
  authors: ["szerzok", "szerzo", "szovegiro", "authors", "author"],
  translator: ["fordito", "translator"],
  hymnal: ["enekeskonyv", "enekeskonyvjele", "hymnal", "songbook"],
  number: ["szam", "sorszam", "enekszam", "number"],
  firstLine: ["elsosor", "kezdosor", "firstline"],
  key: ["hangnem", "key"],
  tempo: ["tempo", "bpm", "tempobpm"],
  tags: ["temak", "tema", "cimkek", "cimke", "tags"],
  copyright: ["szerzoijog", "copyright"],
  rightsStatus: ["jogistatusz", "jogallapot", "rightsstatus"],
  ccli: ["ccli", "ccliszam", "cclinumber"],
  rightsNote: ["jogimegjegyzes", "jogimegjegyzesek", "rightsnote"],
};

const LOOKUP = new Map<string, SongColumn>();
for (const column of SONG_COLUMNS) {
  LOOKUP.set(norm(COLUMN_HEADERS[column]), column);
  for (const alias of ALIASES[column]) LOOKUP.set(norm(alias), column);
}

/** The column a header cell stands for, or null when it is not one of ours. */
export function columnForHeader(header: string): SongColumn | null {
  return LOOKUP.get(norm(header)) ?? null;
}

const RIGHTS: Record<string, SongRightsStatus> = {
  kozkincs: "public_domain",
  publicdomain: "public_domain",
  public_domain: "public_domain",
  licencelt: "licensed",
  licensed: "licensed",
  engedelyezett: "permitted",
  engedellyel: "permitted",
  permitted: "permitted",
  reszleges: "partial",
  partial: "partial",
  ismeretlen: "unknown",
  unknown: "unknown",
};

/** `közkincs`, `licencelt`, … (or the English enum value) → the rights status; null if unknown. */
export function rightsStatusFromCell(value: string): SongRightsStatus | null {
  return RIGHTS[norm(value).replace(/_/g, "")] ?? RIGHTS[norm(value)] ?? null;
}
