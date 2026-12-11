import type { SongInput } from "@churchy/contracts";
import type { CsvDelimiter, CsvEncoding } from "./csv";
import type { SongColumn } from "./columns";

export type IssueSeverity = "error" | "warning";

/**
 * Codes of the validation report. The UI renders `munkater.songImport.issues.<code>` with `params`;
 * `message` is a ready Hungarian sentence from the schema (`huZodErrorMap`, `@churchy/i18n`)
 * and takes precedence when present.
 */
export type IssueCode =
  | "empty"
  | "missingTitleColumn"
  | "tooManyRows"
  | "unknownColumn"
  | "duplicateColumn"
  | "encodingFallback"
  | "extraCells"
  | "missingTitle"
  | "tooLong"
  | "badKey"
  | "ambiguousKey"
  | "badTempo"
  | "badNumber"
  | "hymnalWithoutNumber"
  | "numberWithoutHymnal"
  | "newHymnal"
  | "unknownHymnal"
  | "unknownRights"
  | "badCcli"
  | "duplicateTag"
  | "schema"
  | "fileDuplicate";

export type ImportIssue = {
  severity: IssueSeverity;
  /** 1-based line in the file (header = 1); 0 for the whole file. */
  line: number;
  /** The header as written in the file, or null for a whole-row or whole-file issue. */
  column: string | null;
  code: IssueCode;
  params?: Record<string, string | number>;
  message?: string;
};

export type Decision = "skip" | "update" | "create";

export type DuplicateReason = "title" | "hymnalNumber" | "titleAndNumber";

export type DuplicateInfo = {
  songId: string;
  title: string;
  reason: DuplicateReason;
};

/** What the preview table shows of a row (also what the client receives). */
export type PreviewRow = {
  line: number;
  status: "ok" | "warning" | "error";
  issues: ImportIssue[];
  title: string;
  /** `RÉ 42`, or null. */
  hymnal: string | null;
  key: string | null;
  tags: string[];
  duplicate: DuplicateInfo | null;
  /** Line of an earlier row of the same file this one repeats. */
  repeatsLine: number | null;
  defaultDecision: Decision;
};

export type SongImportPreview = {
  encoding: CsvEncoding;
  delimiter: CsvDelimiter;
  /** The columns found, in file order, with the header as written. */
  columns: { header: string; column: SongColumn }[];
  fileIssues: ImportIssue[];
  rows: PreviewRow[];
  /** Songbooks the import creates for this church (not in the catalog). */
  newHymnals: string[];
  counts: { total: number; ok: number; warning: number; error: number; duplicates: number };
};

/** A row ready to write; only rows without errors have an `input`. */
export type ParsedRow = {
  line: number;
  preview: PreviewRow;
  input: SongInput | null;
  /** ChordPro of the default arrangement (key, tempo, first line), or null. */
  chordpro: string | null;
  /** A songbook ref to a hymnal that does not exist yet: abbreviation + number. */
  pendingRef: { abbreviation: string; number: string } | null;
};

export type ParsedImport = {
  preview: SongImportPreview;
  rows: ParsedRow[];
};

export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
