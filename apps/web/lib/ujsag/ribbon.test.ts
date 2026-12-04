import { describe, expect, it } from "vitest";
import type { ScheduleDay, Service } from "@churchy/schedule";
import { buildRibbon } from "./ribbon";

function service(date: string, time: string, extra: Partial<Service> = {}): Service {
  const starts = `${date}T${time}:00+01:00`;
  const end = `${date}T${String(Number(time.slice(0, 2)) + 1).padStart(2, "0")}:${time.slice(3)}:00+01:00`;
  return {
    id: `r:${date}:${time}`,
    date,
    weekday: 1,
    time,
    startsAt: starts,
    endsAt: end,
    durationMin: 60,
    locationId: "l-1",
    periodId: null,
    ruleId: null,
    status: "regular",
    exceptionId: null,
    reason: null,
    original: null,
    serviceType: "istentisztelet",
    language: "hu",
    title: null,
    note: null,
    livestream: false,
    dayContext: {},
    ...extra,
  };
}

function day(date: string, weekday: number, services: Service[]): ScheduleDay {
  return { date, weekday: weekday as ScheduleDay["weekday"], dayContext: {}, services };
}

// Friday 2026-12-04 … Friday 2026-12-11.
const DAYS = [
  day("2026-12-04", 5, [service("2026-12-04", "18:00")]),
  day("2026-12-05", 6, []),
  day("2026-12-06", 7, [service("2026-12-06", "10:00"), service("2026-12-06", "17:00")]),
  day("2026-12-07", 1, []),
  day("2026-12-08", 2, []),
  day("2026-12-09", 3, [service("2026-12-09", "18:30")]),
  day("2026-12-10", 4, []),
  day("2026-12-11", 5, [service("2026-12-11", "18:00")]),
];
const label = (s: Service) => s.title ?? s.serviceType;
const at = (iso: string) => Date.parse(iso);

describe("buildRibbon", () => {
  it("names what is left of today, then the next Sunday", () => {
    const groups = buildRibbon(DAYS, {
      today: "2026-12-04",
      nowMs: at("2026-12-04T12:00:00+01:00"),
      label,
    });
    expect(groups.map((g) => [g.kind, g.date])).toEqual([
      ["today", "2026-12-04"],
      ["day", "2026-12-06"],
    ]);
    expect(groups[1]!.services.map((s) => s.time)).toEqual(["10:00", "17:00"]);
  });

  it("drops today's services that have ended", () => {
    const groups = buildRibbon(DAYS, {
      today: "2026-12-04",
      nowMs: at("2026-12-04T20:00:00+01:00"),
      label,
    });
    expect(groups.map((g) => g.date)).toEqual(["2026-12-06"]);
  });

  it("on a Sunday afternoon names the rest of today and the following Sunday, not today twice", () => {
    const days = [
      day("2026-12-06", 7, [service("2026-12-06", "10:00"), service("2026-12-06", "17:00")]),
      ...DAYS.slice(3),
      day("2026-12-13", 7, [service("2026-12-13", "10:00")]),
    ];
    const groups = buildRibbon(days, {
      today: "2026-12-06",
      nowMs: at("2026-12-06T12:00:00+01:00"),
      label,
    });
    expect(groups.map((g) => g.date)).toEqual(["2026-12-06", "2026-12-13"]);
    expect(groups[0]!.services.map((s) => s.time)).toEqual(["17:00"]);
  });

  it("labels tomorrow and falls back to the next day with services without a Sunday", () => {
    const days = [
      day("2026-12-07", 1, []),
      day("2026-12-08", 2, [service("2026-12-08", "18:00")]),
      day("2026-12-09", 3, []),
    ];
    const groups = buildRibbon(days, {
      today: "2026-12-07",
      nowMs: at("2026-12-07T09:00:00+01:00"),
      label,
    });
    expect(groups).toHaveLength(1);
    expect(groups[0]!.kind).toBe("tomorrow");
  });

  it("keeps a cancelled service, with its original time when it moved, and counts the overflow", () => {
    const sunday = day("2026-12-06", 7, [
      service("2026-12-06", "09:00", { status: "cancelled" }),
      service("2026-12-06", "10:30", {
        status: "modified",
        original: { time: "10:00", serviceType: "istentisztelet", note: null },
      }),
      service("2026-12-06", "12:00"),
      service("2026-12-06", "17:00"),
    ]);
    const [group] = buildRibbon([sunday], {
      today: "2026-12-04",
      nowMs: at("2026-12-04T12:00:00+01:00"),
      label,
    });
    expect(group!.services.map((s) => s.status)).toEqual(["cancelled", "modified", "regular"]);
    expect(group!.services[1]!.originalTime).toBe("10:00");
    expect(group!.more).toBe(1);
  });

  it("is empty when no service is in range", () => {
    expect(
      buildRibbon([day("2026-12-04", 5, [])], {
        today: "2026-12-04",
        nowMs: at("2026-12-04T12:00:00+01:00"),
        label,
      }),
    ).toEqual([]);
  });
});
