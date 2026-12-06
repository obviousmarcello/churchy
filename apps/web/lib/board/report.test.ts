import { describe, expect, it } from "vitest";
import { readReport, readState } from "./report";

const r = (personId: string, confirmedAt: string | null = null) => ({ personId, confirmedAt });

describe("readReport", () => {
  it("counts a read as done when no confirmation is asked", () => {
    const rep = readReport(["a", "b", "c", "d"], [r("a"), r("b", "2026-12-01T10:00:00Z")], false);
    expect(rep).toEqual({
      recipients: 4,
      read: 2,
      confirmed: 1,
      percent: 50,
      pendingIds: ["c", "d"],
    });
  });

  it("needs the confirmation when asked: a read alone is pending", () => {
    const rep = readReport(["a", "b", "c"], [r("a"), r("b", "2026-12-01T10:00:00Z")], true);
    expect(rep).toMatchObject({ read: 2, confirmed: 1, percent: 33, pendingIds: ["a", "c"] });
  });

  it("ignores receipts of people who are not addressed and handles nobody", () => {
    expect(readReport(["a"], [r("x", "2026-12-01T10:00:00Z")], false)).toMatchObject({
      read: 0,
      percent: 0,
    });
    expect(readReport([], [r("x")], false)).toEqual({
      recipients: 0,
      read: 0,
      confirmed: 0,
      percent: 0,
      pendingIds: [],
    });
  });
});

describe("readState", () => {
  it("tells what the reader still has to do", () => {
    expect(readState({ requiresConfirmation: true }, undefined)).toBe("unread");
    expect(readState({ requiresConfirmation: true }, r("a"))).toBe("toConfirm");
    expect(readState({ requiresConfirmation: true }, r("a", "2026-12-01T10:00:00Z"))).toBe("done");
    expect(readState({ requiresConfirmation: false }, r("a"))).toBe("done");
  });
});
