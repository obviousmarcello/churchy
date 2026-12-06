/**
 * Months of the duty rota (`/munkater/beosztas?honap=2026-12`). Pure: "today" is passed in, all
 * dates are Europe/Budapest civil dates.
 */

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MIN_YEAR = 2000;
const MAX_YEAR = 2200;

/** Query parameter of the month. */
export const MONTH_PARAM = "honap";

/** `2026-12` for any civil date. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/**
 * The month of `?honap=`: a valid `YYYY-MM` within a sane range, otherwise the month of `today`.
 */
export function parseMonth(raw: string | string[] | undefined, today: string): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const match = value === undefined ? null : MONTH_RE.exec(value);
  if (match === null) return monthOf(today);
  const year = Number(match[1]);
  return year >= MIN_YEAR && year <= MAX_YEAR ? (value as string) : monthOf(today);
}

/** `from` and `to` (inclusive civil dates) of a month. */
export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

/** The month `delta` months before (negative) or after (positive). */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const shifted = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}
