import {
  SongInputSchema,
  foldForSearch,
  type Hymnal,
  type Song,
  type SongInput,
} from "@churchy/contracts";
import { huZodErrorMap } from "@churchy/i18n";
import {
  COLUMN_HEADERS,
  columnForHeader,
  rightsStatusFromCell,
  type SongColumn,
} from "./columns";
import { decodeCsv, detectDelimiter, parseCsv, type CsvRecord } from "./csv";
import {
  findDuplicate,
  indexExisting,
  refKey,
  sameSong,
  type Comparable,
} from "./duplicates";
import { parseKeyCell } from "./key";
import {
  MAX_IMPORT_ROWS,
  type Decision,
  type ImportIssue,
  type IssueCode,
  type ParsedImport,
  type ParsedRow,
  type PreviewRow,
  type SongImportPreview,
} from "./types";

/** What the parser needs to know about the church: its visible songbooks and its songs. */
export type ImportReference = {
  hymnals: readonly Hymnal[];
  songs: readonly Song[];
};

const MAX_FIRST_LINE = 300;
const MAX_HYMNAL_ABBREVIATION = 12;
const NUMBER = /^\d{1,4}[a-zA-Z]?$/;
const COMBINED = /^(.+?)\s+(\d{1,4}[a-zA-Z]?)$/;

const single = (value: string): string => value.replace(/\s*[\r\n]+\s*/g, " ").trim();

const foldKey = (value: string): string =>
  foldForSearch(value)
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .trim();

/** Zod paths of `SongInput` → the column a message belongs to. */
const PATH_COLUMN: Record<string, SongColumn> = {
  title: "title",
  artist: "artist",
  tags: "tags",
  copyright: "copyright",
  authors: "authors",
  originalTitle: "originalTitle",
  translator: "translator",
  rightsStatus: "rightsStatus",
  rightsNote: "rightsNote",
  hymnalRefs: "number",
};

/**
 * Reads an uploaded song CSV (D-64 AC3): decodes it, finds the columns by their (Hungarian)
 * headers, validates every row with the contract schema and a Hungarian report, and flags
 * duplicates of songs the church already has and repeats inside the file. Pure: no I/O.
 */
export function parseSongImport(bytes: Uint8Array, reference: ImportReference): ParsedImport {
  const decoded = decodeCsv(bytes);
  const delimiter = detectDelimiter(decoded.text);
  const records = parseCsv(decoded.text, delimiter);

  const fileIssues: ImportIssue[] = [];
  const fileIssue = (
    severity: ImportIssue["severity"],
    code: IssueCode,
    params?: ImportIssue["params"],
  ) => fileIssues.push({ severity, line: 0, column: null, code, ...(params ? { params } : {}) });

  if (decoded.encoding === "windows-1250") fileIssue("warning", "encodingFallback");

  const finish = (
    columns: SongImportPreview["columns"],
    rows: ParsedRow[],
    newHymnals: string[],
  ): ParsedImport => {
    const previews = rows.map((r) => r.preview);
    return {
      rows,
      preview: {
        encoding: decoded.encoding,
        delimiter,
        columns,
        fileIssues,
        rows: previews,
        newHymnals,
        counts: {
          total: previews.length,
          ok: previews.filter((r) => r.status === "ok").length,
          warning: previews.filter((r) => r.status === "warning").length,
          error: previews.filter((r) => r.status === "error").length,
          duplicates: previews.filter((r) => r.duplicate !== null || r.repeatsLine !== null).length,
        },
      },
    };
  };

  const [headerRecord, ...dataRecords] = records;
  if (headerRecord === undefined) {
    fileIssue("error", "empty");
    return finish([], [], []);
  }

  // header → column (first occurrence wins)
  const indexOf = new Map<SongColumn, number>();
  const headerOf = new Map<SongColumn, string>();
  const columns: SongImportPreview["columns"] = [];
  headerRecord.cells.forEach((raw, i) => {
    const header = raw.trim();
    if (header === "") return;
    const column = columnForHeader(header);
    if (column === null) fileIssue("warning", "unknownColumn", { header });
    else if (indexOf.has(column)) fileIssue("warning", "duplicateColumn", { header });
    else {
      indexOf.set(column, i);
      headerOf.set(column, header);
      columns.push({ header, column });
    }
  });
  if (!indexOf.has("title")) {
    fileIssue("error", "missingTitleColumn", { header: COLUMN_HEADERS.title });
    return finish(columns, [], []);
  }
  if (dataRecords.length === 0) {
    fileIssue("error", "empty");
    return finish(columns, [], []);
  }
  if (dataRecords.length > MAX_IMPORT_ROWS) {
    fileIssue("error", "tooManyRows", { max: MAX_IMPORT_ROWS });
    return finish(columns, [], []);
  }

  const visible = [...reference.hymnals];
  const hymnalByKey = new Map<string, Hymnal>();
  for (const h of visible) {
    hymnalByKey.set(foldKey(h.abbreviation), h);
    if (!hymnalByKey.has(foldKey(h.name))) hymnalByKey.set(foldKey(h.name), h);
  }
  const existing = indexExisting(reference.songs);
  const newHymnals = new Map<string, string>(); // folded abbreviation → abbreviation as typed
  const seen: { line: number; comparable: Comparable }[] = [];
  const rows: ParsedRow[] = [];

  for (const record of dataRecords) {
    rows.push(
      parseRow(record, {
        indexOf,
        headerOf,
        hymnalByKey,
        newHymnals,
        existing,
        seen,
        headerWidth: headerRecord.cells.length,
      }),
    );
  }
  return finish(columns, rows, [...newHymnals.values()]);
}

type RowContext = {
  indexOf: Map<SongColumn, number>;
  headerOf: Map<SongColumn, string>;
  hymnalByKey: Map<string, Hymnal>;
  newHymnals: Map<string, string>;
  existing: ReturnType<typeof indexExisting>;
  seen: { line: number; comparable: Comparable }[];
  headerWidth: number;
};

function parseRow(record: CsvRecord, cx: RowContext): ParsedRow {
  const issues: ImportIssue[] = [];
  const cell = (column: SongColumn): string => {
    const i = cx.indexOf.get(column);
    return i === undefined ? "" : single(record.cells[i] ?? "");
  };
  const add = (
    severity: ImportIssue["severity"],
    column: SongColumn | null,
    code: IssueCode,
    params?: ImportIssue["params"],
    message?: string,
  ) =>
    issues.push({
      severity,
      line: record.line,
      column: column === null ? null : (cx.headerOf.get(column) ?? COLUMN_HEADERS[column]),
      code,
      ...(params ? { params } : {}),
      ...(message ? { message } : {}),
    });

  if (record.cells.length > cx.headerWidth && record.cells.slice(cx.headerWidth).some((c) => c.trim())) {
    add("warning", null, "extraCells", { count: record.cells.length - cx.headerWidth });
  }

  const title = cell("title");
  if (title === "") add("error", "title", "missingTitle");

  const firstLine = cell("firstLine");
  if (firstLine.length > MAX_FIRST_LINE) {
    add("error", "firstLine", "tooLong", { max: MAX_FIRST_LINE });
  }

  // key
  let key: string | null = null;
  const keyCell = cell("key");
  if (keyCell !== "") {
    const parsed = parseKeyCell(keyCell);
    if (!parsed.ok) add("error", "key", "badKey", { value: keyCell });
    else {
      key = parsed.key;
      if (parsed.ambiguousB) add("warning", "key", "ambiguousKey", { value: keyCell, key });
    }
  }

  // tempo
  let tempo: number | null = null;
  const tempoCell = cell("tempo");
  if (tempoCell !== "") {
    const m = /^(\d{1,3})\s*(bpm)?$/i.exec(tempoCell);
    const value = m ? Number(m[1]) : NaN;
    if (!(value >= 20 && value <= 300)) add("error", "tempo", "badTempo", { value: tempoCell });
    else tempo = value;
  }

  // tags
  const tags: string[] = [];
  for (const part of cell("tags").split(/[|;,]/)) {
    const tag = part.trim();
    if (tag === "") continue;
    if (tags.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      add("warning", "tags", "duplicateTag", { tag });
    } else tags.push(tag);
  }

  // rights
  let rightsStatus: SongInput["rightsStatus"] = "unknown";
  const statusCell = cell("rightsStatus");
  if (statusCell !== "") {
    const status = rightsStatusFromCell(statusCell);
    if (status === null) add("warning", "rightsStatus", "unknownRights", { value: statusCell });
    else rightsStatus = status;
  }
  const ccli = cell("ccli");
  if (ccli !== "" && !/^\d{1,10}$/.test(ccli)) add("warning", "ccli", "badCcli", { value: ccli });
  const note = [cell("rightsNote"), ccli !== "" ? `CCLI ${ccli}` : ""].filter(Boolean).join(" · ");

  // hymnal ref
  let hymnalCell = cell("hymnal");
  let numberCell = cell("number").replace(/\.$/, "");
  if (hymnalCell === "" && numberCell !== "") {
    const combined = COMBINED.exec(numberCell);
    if (combined) {
      hymnalCell = combined[1]!.trim();
      numberCell = combined[2]!;
    }
  }
  let ref: { hymnalId: string; number: string } | null = null;
  let pendingRef: ParsedRow["pendingRef"] = null;
  let hymnalLabel: string | null = null;
  let refCompareKey: string | null = null;
  if (hymnalCell !== "" && numberCell === "") add("warning", "hymnal", "hymnalWithoutNumber");
  else if (hymnalCell === "" && numberCell !== "") add("warning", "number", "numberWithoutHymnal");
  else if (hymnalCell !== "") {
    if (!NUMBER.test(numberCell)) add("error", "number", "badNumber", { value: numberCell });
    else {
      const found = cx.hymnalByKey.get(foldKey(hymnalCell));
      if (found) {
        ref = { hymnalId: found.id, number: numberCell };
        hymnalLabel = `${found.abbreviation} ${numberCell}`;
        refCompareKey = refKey(found.id, numberCell);
      } else if (hymnalCell.length <= MAX_HYMNAL_ABBREVIATION) {
        const folded = foldKey(hymnalCell);
        const abbreviation = cx.newHymnals.get(folded) ?? hymnalCell;
        pendingRef = { abbreviation, number: numberCell };
        hymnalLabel = `${abbreviation} ${numberCell}`;
        refCompareKey = refKey(`new:${folded}`, numberCell);
        if (!cx.newHymnals.has(folded)) {
          cx.newHymnals.set(folded, hymnalCell);
          add("warning", "hymnal", "newHymnal", { name: hymnalCell });
        }
      } else {
        add("error", "hymnal", "unknownHymnal", { name: hymnalCell, max: MAX_HYMNAL_ABBREVIATION });
      }
    }
  }

  // schema (the contract's own limits, in Hungarian)
  const candidate = {
    title,
    artist: cell("artist") || null,
    tags,
    copyright: cell("copyright") || null,
    songbook: null,
    authors: cell("authors") || null,
    originalTitle: cell("originalTitle") || null,
    translator: cell("translator") || null,
    rightsStatus,
    rightsNote: note || null,
    hymnalRefs: ref ? [{ hymnalId: ref.hymnalId, number: ref.number, versesNote: null }] : [],
  };
  const parsed = SongInputSchema.safeParse(candidate, { error: huZodErrorMap });
  if (!parsed.success && title !== "") {
    for (const issue of parsed.error.issues) {
      const head = String(issue.path[0] ?? "");
      const column = PATH_COLUMN[head] ?? null;
      add("error", column, "schema", undefined, issue.message);
    }
  }

  const hasError = issues.some((i) => i.severity === "error");
  const comparable: Comparable = {
    title,
    refs: new Set(refCompareKey === null ? [] : [refCompareKey]),
  };

  let duplicate: PreviewRow["duplicate"] = null;
  let repeatsLine: number | null = null;
  if (!hasError) {
    duplicate = findDuplicate(comparable, cx.existing);
    const earlier = cx.seen.find((s) => sameSong(comparable, s.comparable) !== null);
    if (earlier) {
      repeatsLine = earlier.line;
      add("warning", null, "fileDuplicate", { line: earlier.line });
    } else cx.seen.push({ line: record.line, comparable });
  }

  const status: PreviewRow["status"] = hasError
    ? "error"
    : issues.some((i) => i.severity === "warning")
      ? "warning"
      : "ok";
  const defaultDecision: Decision =
    hasError || repeatsLine !== null || duplicate !== null ? "skip" : "create";

  const preview: PreviewRow = {
    line: record.line,
    status,
    issues,
    title,
    hymnal: hymnalLabel,
    key,
    tags,
    duplicate,
    repeatsLine,
    defaultDecision,
  };

  const chordpro =
    key !== null || tempo !== null || firstLine !== ""
      ? [
          key !== null ? `{key: ${key}}` : null,
          tempo !== null ? `{tempo: ${tempo}}` : null,
          firstLine !== "" ? `\n${firstLine}` : null,
        ]
          .filter((l): l is string => l !== null)
          .join("\n")
          .trim()
      : null;

  return {
    line: record.line,
    preview,
    input: hasError || !parsed.success ? null : (parsed.data as SongInput),
    chordpro,
    pendingRef,
  };
}
