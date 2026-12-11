/**
 * Pure CSV reading for the song import (D-64 AC3): text decoding, separator detection and an
 * RFC 4180 style parser (quoted fields, doubled quotes, line breaks inside quotes). No dependency.
 */

export type CsvEncoding = "utf-8" | "utf-8-bom" | "windows-1250";

export type DecodedCsv = { text: string; encoding: CsvEncoding };

/**
 * Decodes the bytes of an uploaded file. UTF-8 (with or without byte order mark) is tried first;
 * bytes that are not valid UTF-8 are read as Windows-1250, the encoding older Hungarian Excel
 * versions save "CSV (separated by commas)" in. `TextDecoder` supports it in Node with full ICU
 * (the default builds), so this needs no dependency.
 */
export function decodeCsv(bytes: Uint8Array): DecodedCsv {
  const bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(
      bom ? bytes.subarray(3) : bytes,
    );
    return { text, encoding: bom ? "utf-8-bom" : "utf-8" };
  } catch {
    return { text: new TextDecoder("windows-1250").decode(bytes), encoding: "windows-1250" };
  }
}

export type CsvDelimiter = ";" | "," | "\t";

/**
 * The separator of the first non-empty line, counting only characters outside quotes. `;` wins
 * ties (Hungarian Excel), then `,`.
 */
export function detectDelimiter(text: string): CsvDelimiter {
  const counts: Record<CsvDelimiter, number> = { ";": 0, ",": 0, "\t": 0 };
  let quoted = false;
  let seen = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) {
      if (seen) break;
    } else if (!quoted) {
      seen = true;
      if (ch === ";" || ch === "," || ch === "\t") counts[ch] += 1;
    }
  }
  if (counts[";"] >= counts[","] && counts[";"] >= counts["\t"] && counts[";"] > 0) return ";";
  if (counts[","] >= counts["\t"] && counts[","] > 0) return ",";
  if (counts["\t"] > 0) return "\t";
  return ";";
}

export type CsvRecord = {
  /** 1-based line of the file where the record starts (as shown in Excel and editors). */
  line: number;
  cells: string[];
};

/**
 * Splits `text` into records. Empty lines are skipped; a leading byte order mark is dropped.
 * An unterminated quote swallows the rest of the file, which the row validation then reports as
 * a too long cell.
 */
export function parseCsv(text: string, delimiter: CsvDelimiter): CsvRecord[] {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let startLine = 1;
  let touched = false;

  const endCell = () => {
    cells.push(cell);
    cell = "";
  };
  const endRecord = () => {
    endCell();
    if (touched && cells.some((c) => c.trim() !== "")) records.push({ line: startLine, cells });
    cells = [];
    touched = false;
  };

  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!;
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else {
        if (ch === "\n") line++;
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell === "") {
      quoted = true;
      touched = true;
    } else if (ch === delimiter) {
      touched = true;
      endCell();
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      endRecord();
      line++;
      startLine = line;
    } else {
      touched = true;
      cell += ch;
    }
  }
  endRecord();
  return records;
}
