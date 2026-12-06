import { formatDecimal } from "@churchy/hu";

/** Rules for files of the internal documents library (D-79). */

/** Largest file the library takes (10 MB). */
export const MAX_DOC_BYTES = 10 * 1024 * 1024;

const EXTENSIONS = new Set(["pdf", "doc", "docx", "xls", "xlsx", "odt", "ods", "txt", "png", "jpg", "jpeg"]);

/** Whether a file with this name may be uploaded (by extension; the MIME type is browser-provided). */
export function isAllowedDocType(filename: string, _mime: string): boolean {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  return EXTENSIONS.has(ext);
}

/** The accept attribute of the file input. */
export const DOC_ACCEPT = [...EXTENSIONS].map((e) => `.${e}`).join(",");

const UNITS = ["B", "KB", "MB", "GB"] as const;

/** `1,2 MB`: Hungarian decimal comma. */
export function formatFileSize(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${formatDecimal(value, { fractionDigits: unit === 0 ? 0 : 1 })} ${UNITS[unit]}`;
}
