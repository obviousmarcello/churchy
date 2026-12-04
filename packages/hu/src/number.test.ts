import { describe, expect, it } from "vitest";
import { formatDecimal } from "./number";

describe("formatDecimal", () => {
  it("uses the decimal comma", () => {
    expect(formatDecimal(0.45)).toBe("0,45");
    expect(formatDecimal(1.85, { fractionDigits: 2 })).toBe("1,85");
  });

  it("drops trailing zeros unless the digits are fixed", () => {
    expect(formatDecimal(2)).toBe("2");
    expect(formatDecimal(1.5)).toBe("1,5");
    expect(formatDecimal(2, { fractionDigits: 2 })).toBe("2,00");
  });

  it("rounds to the allowed digits", () => {
    expect(formatDecimal(1.7778)).toBe("1,78");
  });

  it("rejects non-finite numbers", () => {
    expect(() => formatDecimal(Number.NaN)).toThrow(RangeError);
  });
});
