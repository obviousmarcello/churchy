import { describe, expect, it } from "vitest";
import type { Event } from "@churchy/contracts";
import type { Occurrence } from "@churchy/events";
import { FOLLOWING_ROWS, followingRows, pickLead, regularGroups } from "./front-page";

function event(id: string, extra: Partial<Event> = {}): Event {
  return {
    id,
    tenantId: "t-1",
    calendarId: "c-1",
    visibility: "public",
    slug: id,
    title: id,
    body: null,
    startsAt: "2026-12-05T16:00:00+01:00",
    endsAt: null,
    allDay: false,
    rrule: null,
    exdates: [],
    parentEventId: null,
    recurrenceId: null,
    locationId: null,
    groupId: null,
    teamId: null,
    category: null,
    coverMediaId: null,
    status: "published",
    createdBy: null,
    externalRef: null,
    setlistId: null,
    youtubeUrl: null,
    isPrivate: false,
    createdAt: "2026-01-01T00:00:00+01:00",
    updatedAt: "2026-01-01T00:00:00+01:00",
    ...extra,
  } as Event;
}

function occ(e: Event, startMs: number, series: string | null = null): Occurrence<Event> {
  const iso = new Date(startMs).toISOString();
  return {
    event: e,
    seriesId: series,
    start: iso,
    end: iso,
    startMs,
    endMs: startMs + 3_600_000,
    date: iso.slice(0, 10),
    lastDate: iso.slice(0, 10),
    allDay: false,
    recurrenceId: null,
    isOverride: false,
  };
}

const NOW = Date.parse("2026-12-04T12:00:00+01:00");
const HOUR = 3_600_000;

describe("pickLead", () => {
  it("prefers the first one-off event over an earlier series occurrence", () => {
    const weekly = occ(event("babamama", { rrule: "FREQ=WEEKLY" }), NOW + HOUR, "babamama");
    const tea = occ(event("tea"), NOW + 30 * HOUR);
    expect(pickLead([weekly, tea], NOW)?.event.id).toBe("tea");
  });

  it("falls back to the first occurrence, skips ended ones, and is null when nothing is ahead", () => {
    const weekly = occ(event("babamama", { rrule: "FREQ=WEEKLY" }), NOW + HOUR, "babamama");
    const ended = occ(event("old"), NOW - 5 * HOUR);
    expect(pickLead([ended, weekly], NOW)?.event.id).toBe("babamama");
    expect(pickLead([ended], NOW)).toBeNull();
    expect(pickLead([], NOW)).toBeNull();
  });
});

describe("followingRows", () => {
  it("lists the next occurrences without the lead, at most the row count", () => {
    const list = Array.from({ length: 8 }, (_, i) => occ(event(`e${i}`), NOW + (i + 1) * HOUR));
    const lead = list[1]!;
    const rows = followingRows(list, lead, NOW);
    expect(rows).toHaveLength(FOLLOWING_ROWS);
    expect(rows.map((o) => o.event.id)).not.toContain("e1");
    expect(rows[0]!.event.id).toBe("e0");
  });

  it("keeps another occurrence of the lead's own series", () => {
    const series = event("ebed", { rrule: "FREQ=MONTHLY" });
    const first = occ(series, NOW + HOUR, "ebed");
    const second = occ(series, NOW + 800 * HOUR, "ebed");
    expect(followingRows([first, second], first, NOW)).toEqual([second]);
  });
});

describe("regularGroups", () => {
  const series = (id: string, category: string | null, title = id) =>
    event(id, { rrule: "FREQ=WEEKLY", category, title });

  it("groups recurring events by category, left out without one, sorted by Hungarian collation", () => {
    const groups = regularGroups([
      series("a", "Zene"),
      series("b", "Ifjúság"),
      series("c", "Ifjúság", "Ifi"),
      series("d", null),
      event("single", { category: "Zene" }),
      event("override", { rrule: "FREQ=WEEKLY", parentEventId: "a", category: "Zene" }),
    ]);
    expect(groups.map((g) => g.category)).toEqual(["Ifjúság", "Zene"]);
    expect(groups[0]!.series.map((s) => s.id)).toEqual(["b", "c"]);
    expect(groups[1]!.series.map((s) => s.id)).toEqual(["a"]);
  });

  it("keeps the four largest categories and is empty without recurring events", () => {
    const many = ["A", "B", "C", "D", "E"].flatMap((c, i) =>
      Array.from({ length: 5 - i }, (_, n) => series(`${c}${n}`, c)),
    );
    const groups = regularGroups(many);
    expect(groups.map((g) => g.category)).toEqual(["A", "B", "C", "D"]);
    expect(groups.every((g) => g.series.length <= 3)).toBe(true);
    expect(regularGroups([event("x")])).toEqual([]);
  });
});
