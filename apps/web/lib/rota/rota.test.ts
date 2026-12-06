import { describe, expect, it } from "vitest";
import { planMonthFill, type FillService } from "./fill";
import {
  buildRotaGrid,
  occurrenceOf,
  pickTeam,
  rotaTeams,
  type RotaAssignment,
  type RotaOccurrence,
  type RotaPosition,
  type RotaService,
} from "./grid";
import { monthBounds, monthOf, parseMonth, shiftMonth } from "./month";

describe("months", () => {
  it("reads ?honap= and falls back to the month of today", () => {
    expect(parseMonth("2027-02", "2026-12-06")).toBe("2027-02");
    expect(parseMonth(["2027-03", "2027-04"], "2026-12-06")).toBe("2027-03");
    expect(parseMonth(undefined, "2026-12-06")).toBe("2026-12");
    for (const bad of [
      "2026-13",
      "2026-00",
      "26-12",
      "2026-1",
      "december",
      "",
      "1999-12",
      "2300-01",
    ]) {
      expect(parseMonth(bad, "2026-12-06"), bad).toBe("2026-12");
    }
  });

  it("knows the first and last day, also in a leap February", () => {
    expect(monthBounds("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthBounds("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(monthBounds("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthBounds("2027-02").to).toBe("2027-02-28");
  });

  it("moves across the year boundary", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-06", 0)).toBe("2026-06");
    expect(shiftMonth("2026-06", 14)).toBe("2027-08");
    expect(monthOf("2026-12-24")).toBe("2026-12");
  });
});

const positions: RotaPosition[] = [
  { id: "pos-kereszt", name: "Kereszthordozó", minCount: 1, maxCount: 1 },
  { id: "pos-gyertya", name: "Gyertyavivő", minCount: 2, maxCount: 2 },
  { id: "pos-segito", name: "Segítő", minCount: 0, maxCount: null },
];
const service = (key: string, startsAt: string, extra: Partial<RotaService> = {}): RotaService => ({
  key,
  locationId: "loc-templom",
  serviceType: "szentmise",
  startsAt,
  endsAt: new Date(Date.parse(startsAt) + 75 * 60_000).toISOString(),
  ...extra,
});
const occ = (id: string, startsAt: string): RotaOccurrence => ({
  id,
  locationId: "loc-templom",
  serviceType: "szentmise",
  startsAt,
});
const asg = (
  id: string,
  occurrenceId: string | null,
  positionId: string,
  personId: string,
  status: RotaAssignment["status"] = "accepted",
): RotaAssignment => ({ id, occurrenceId, positionId, personId, status });

describe("buildRotaGrid", () => {
  const s1 = service("s1", "2026-12-06T09:00:00Z");
  const s2 = service("s2", "2026-12-13T09:00:00Z");
  const s3 = service("s3", "2026-12-20T09:00:00Z", { cancelled: true });
  const occurrences = [occ("o1", "2026-12-06T10:00:00+01:00"), occ("o2", "2026-12-13T09:00:00Z")];

  it("orders the rows by time, drops cancelled services and gives every row a cell per position", () => {
    const grid = buildRotaGrid({
      services: [s2, s3, s1],
      occurrences,
      positions,
      assignments: [],
    });
    expect(grid.rows.map((r) => r.service.key)).toEqual(["s1", "s2"]);
    expect(grid.rows[0]!.cells.map((c) => c.positionId)).toEqual(positions.map((p) => p.id));
  });

  it("matches the occurrence by place, type and instant (offsets do not matter)", () => {
    expect(occurrenceOf(s1, occurrences)?.id).toBe("o1");
    expect(occurrenceOf(service("x", "2026-12-27T09:00:00Z"), occurrences)).toBeNull();
    expect(occurrenceOf({ ...s1, serviceType: "ige" }, occurrences)).toBeNull();
  });

  it("counts who is on a position, what is missing and whether it is open", () => {
    const grid = buildRotaGrid({
      services: [s1, s2],
      occurrences,
      positions,
      assignments: [
        asg("a1", "o1", "pos-kereszt", "p-anna"),
        asg("a2", "o1", "pos-gyertya", "p-bence", "requested"),
        asg("a3", "o1", "pos-gyertya", "p-csilla", "declined"),
        asg("a4", "o1", "pos-segito", "p-dora", "swap_requested"),
        asg("a5", "o1", "pos-segito", "p-geza", "cancelled"),
        asg("a6", "o2", "pos-kereszt", "p-anna"),
        // Other service or planless without an occurrence: not in these cells.
        asg("a7", "o9", "pos-kereszt", "p-elek"),
        asg("a8", null, "pos-kereszt", "p-feri"),
      ],
    });
    const [first, second] = grid.rows;
    expect(first!.occurrenceId).toBe("o1");
    const [cross, candle, helper] = first!.cells;
    expect(cross).toMatchObject({ filled: 1, missing: 0, open: false });
    // One accepted-like place of two; the declined person is shown but does not count.
    expect(candle!.entries.map((e) => e.personId)).toEqual(["p-bence", "p-csilla"]);
    expect(candle).toMatchObject({ filled: 1, missing: 1, open: true });
    // No maximum: always open; cancelled assignments are gone.
    expect(helper!.entries.map((e) => e.personId)).toEqual(["p-dora"]);
    expect(helper).toMatchObject({ filled: 1, missing: 0, open: true });
    expect(first!.missing).toBe(1);
    expect(second!.cells[0]).toMatchObject({ filled: 1, missing: 0 });
    expect(second!.missing).toBe(2);
    expect(grid.rowsMissing).toBe(2);
    expect(grid.missingTotal).toBe(3);
  });

  it("counts the services per person once, not per position", () => {
    const grid = buildRotaGrid({
      services: [s1, s2],
      occurrences,
      positions,
      assignments: [
        asg("a1", "o1", "pos-kereszt", "p-anna"),
        asg("a2", "o1", "pos-segito", "p-anna"),
        asg("a3", "o2", "pos-kereszt", "p-anna"),
        asg("a4", "o2", "pos-gyertya", "p-bence", "declined"),
      ],
    });
    expect(grid.perPerson.get("p-anna")).toBe(2);
    expect(grid.perPerson.has("p-bence")).toBe(false);
  });

  it("shows services without an occurrence as completely open", () => {
    const grid = buildRotaGrid({ services: [s1], occurrences: [], positions, assignments: [] });
    expect(grid.rows[0]).toMatchObject({ occurrenceId: null, missing: 3 });
  });
});

describe("teams of the rota", () => {
  const teams = [
    { id: "t1", kind: "music" as const },
    { id: "t2", kind: "liturgy" as const },
    { id: "t3", kind: "tech" as const },
    { id: "t4", kind: "other" as const },
  ];

  it("leaves the music teams to the service plan", () => {
    expect(rotaTeams(teams).map((t) => t.id)).toEqual(["t2", "t3", "t4"]);
  });

  it("opens the requested team, else one of mine, else the first", () => {
    const rota = rotaTeams(teams);
    expect(pickTeam(rota, "t3", new Set(["t4"]))?.id).toBe("t3");
    expect(pickTeam(rota, "t1", new Set(["t4"]))?.id).toBe("t4");
    expect(pickTeam(rota, undefined, new Set())?.id).toBe("t2");
    expect(pickTeam([], undefined, new Set())).toBeNull();
  });
});

describe("planMonthFill", () => {
  const members = ["a", "b", "c"].map((id) => ({
    id,
    active: true,
    positionIds: ["pos-kereszt", "pos-gyertya"],
    maxPerMonth: null,
  }));
  const svc = (key: string, day: number, places: FillService["places"]): FillService => ({
    key,
    startsAt: `2026-12-${String(day).padStart(2, "0")}T09:00:00Z`,
    endsAt: `2026-12-${String(day).padStart(2, "0")}T10:15:00Z`,
    date: `2026-12-${String(day).padStart(2, "0")}`,
    places,
  });

  it("rotates fairly: everybody serves before anybody serves twice", () => {
    const { picks, unfilled } = planMonthFill({
      services: [
        svc("s1", 6, [{ positionId: "pos-kereszt", missing: 1 }]),
        svc("s2", 13, [{ positionId: "pos-kereszt", missing: 1 }]),
        svc("s3", 20, [{ positionId: "pos-kereszt", missing: 1 }]),
      ],
      members,
      absences: [],
      assignments: [],
    });
    expect(unfilled).toBe(0);
    expect(picks.map((p) => p.personId).sort()).toEqual(["a", "b", "c"]);
  });

  it("never puts one person on two places of the same service", () => {
    const { picks } = planMonthFill({
      services: [
        svc("s1", 6, [
          { positionId: "pos-kereszt", missing: 1 },
          { positionId: "pos-gyertya", missing: 2 },
        ]),
      ],
      members,
      absences: [],
      assignments: [],
    });
    expect(picks).toHaveLength(3);
    expect(new Set(picks.map((p) => p.personId)).size).toBe(3);
  });

  it("counts the unfilled places when nobody is left", () => {
    const { picks, unfilled } = planMonthFill({
      services: [svc("s1", 6, [{ positionId: "pos-gyertya", missing: 4 }])],
      members,
      absences: [],
      assignments: [],
    });
    expect(picks).toHaveLength(3);
    expect(unfilled).toBe(1);
  });

  it("respects absences and people who are busy elsewhere", () => {
    const { picks } = planMonthFill({
      services: [svc("s1", 6, [{ positionId: "pos-kereszt", missing: 1 }])],
      members,
      absences: [{ personId: "a", startDate: "2026-12-01", endDate: "2026-12-10" }],
      assignments: [
        { personId: "b", startsAt: "2026-12-06T09:30:00Z", endsAt: "2026-12-06T11:00:00Z" },
      ],
    });
    expect(picks).toEqual([{ serviceKey: "s1", positionId: "pos-kereszt", personId: "c" }]);
  });

  it("works through the services in time order whatever the input order", () => {
    const { picks } = planMonthFill({
      services: [
        svc("late", 20, [{ positionId: "pos-kereszt", missing: 1 }]),
        svc("early", 6, [{ positionId: "pos-kereszt", missing: 1 }]),
      ],
      members: members.slice(0, 2),
      absences: [],
      assignments: [
        // "a" served last week: "b" goes first.
        { personId: "a", startsAt: "2026-11-29T09:00:00Z", endsAt: "2026-11-29T10:00:00Z" },
      ],
    });
    expect(picks.map((p) => `${p.serviceKey}:${p.personId}`)).toEqual(["early:b", "late:a"]);
  });

  it("does nothing when nothing is missing", () => {
    expect(
      planMonthFill({
        services: [svc("s1", 6, [{ positionId: "pos-kereszt", missing: 0 }])],
        members,
        absences: [],
        assignments: [],
      }),
    ).toEqual({ picks: [], unfilled: 0 });
  });
});
