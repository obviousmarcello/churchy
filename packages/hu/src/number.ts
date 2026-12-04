/**
 * Hungarian decimal number: a decimal comma and, from 10 000 up, groups of three digits separated
 * by a no-break space (`0,45`, `1,85`, `12 345,5`). Always shows `fractionDigits` digits when
 * given (default: up to 2, trailing zeros dropped).
 *
 * @example formatDecimal(0.45) // "0,45"
 * @example formatDecimal(1.85, { fractionDigits: 2 }) // "1,85"
 */
export interface DecimalOptions {
  /** Exact number of fraction digits; without it, up to two and no trailing zeros. */
  fractionDigits?: number;
}

export function formatDecimal(value: number, options: DecimalOptions = {}): string {
  if (!Number.isFinite(value)) throw new RangeError(`Invalid number: ${value}`);
  const { fractionDigits } = options;
  return new Intl.NumberFormat("hu-HU", {
    minimumFractionDigits: fractionDigits ?? 0,
    maximumFractionDigits: fractionDigits ?? 2,
  }).format(value);
}
