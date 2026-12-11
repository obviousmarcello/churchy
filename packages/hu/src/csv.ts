const FORMULA_START = /^[=+\-@\t\r]/;
const NUMBER_LIKE = /^-?\d+(,\d+)?$/;

/**
 * Hungarian Excel CSV: UTF-8 with BOM, `;` separator, CRLF lines, cells with `;`, quotes or line
 * breaks quoted. Text that Excel would run as a formula gets a leading apostrophe (a number with a
 * decimal comma, such as `-1,5`, is left alone). Cells arrive already formatted (dates, decimals
 * through this package), so the encoder is generic.
 */
export function toExcelCsv(rows: readonly (readonly string[])[]): string {
  const cell = (value: string): string => {
    const safe = FORMULA_START.test(value) && !NUMBER_LIKE.test(value) ? `'${value}` : value;
    return /[;"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return `\uFEFF${rows.map((r) => r.map(cell).join(";")).join("\r\n")}\r\n`;
}
