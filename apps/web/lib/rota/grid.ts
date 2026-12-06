/**
 * The month grid of the duty rota (*Szolgálati beosztás*, FR-812, SDD §24.4): the services of a
 * month as rows, the positions of one team as columns, who serves in each cell and where people
 * are still missing. Pure: everything it needs is passed in.
 */

import type { AssignmentStatus, Team } from "@churchy/contracts";

export interface RotaService {
  /** Stable key of the service (the schedule engine's id). */
  readonly key: string;
  readonly locationId: string;
  readonly serviceType: string;
  readonly startsAt: string;
  readonly endsAt: string;
  /** Cancelled services are not part of the rota. */
  readonly cancelled?: boolean;
}

export interface RotaOccurrence {
  readonly id: string;
  readonly locationId: string;
  readonly serviceType: string;
  readonly startsAt: string;
}

export interface RotaPosition {
  readonly id: string;
  readonly name: string;
  readonly minCount: number;
  readonly maxCount: number | null;
}

export interface RotaAssignment {
  readonly id: string;
  readonly occurrenceId: string | null;
  readonly positionId: string;
  readonly personId: string;
  readonly status: AssignmentStatus;
}

export interface RotaEntry {
  readonly assignmentId: string;
  readonly personId: string;
  readonly status: AssignmentStatus;
}

export interface RotaCell {
  readonly positionId: string;
  /** Everybody put on the position: declined ones stay visible, cancelled ones are gone. */
  readonly entries: readonly RotaEntry[];
  /** People who still count: requested, accepted and swap-requested ones. */
  readonly filled: number;
  /** `minCount - filled`, never negative. */
  readonly missing: number;
  /** Whether another person may still be put on the position (`maxCount`). */
  readonly open: boolean;
}

export interface RotaRow {
  readonly service: RotaService;
  /** The materialized occurrence, if there is one (lazily created on the first assignment). */
  readonly occurrenceId: string | null;
  readonly cells: readonly RotaCell[];
  /** People missing in the whole row. */
  readonly missing: number;
}

export interface RotaGrid {
  readonly rows: readonly RotaRow[];
  /** Number of rows with a missing person. */
  readonly rowsMissing: number;
  /** Sum of the missing people. */
  readonly missingTotal: number;
  /** How many services each person serves in the month (declined and cancelled not counted). */
  readonly perPerson: ReadonlyMap<string, number>;
}

/** Statuses that occupy a place on a position. */
export const OCCUPYING: readonly AssignmentStatus[] = ["requested", "accepted", "swap_requested"];

/** The occurrence a service is lazily materialized as, matched like the rest of the app does. */
export function occurrenceOf(
  service: Pick<RotaService, "locationId" | "serviceType" | "startsAt">,
  occurrences: readonly RotaOccurrence[],
): RotaOccurrence | null {
  return (
    occurrences.find(
      (o) =>
        o.locationId === service.locationId &&
        o.serviceType === service.serviceType &&
        Date.parse(o.startsAt) === Date.parse(service.startsAt),
    ) ?? null
  );
}

/**
 * Rows in time order (cancelled services left out), one cell per position in the order given.
 * Assignments of other positions or services are ignored, so the caller may pass a whole month
 * of a team without filtering.
 */
export function buildRotaGrid(input: {
  readonly services: readonly RotaService[];
  readonly occurrences: readonly RotaOccurrence[];
  readonly positions: readonly RotaPosition[];
  readonly assignments: readonly RotaAssignment[];
}): RotaGrid {
  const { positions, assignments } = input;
  const services = input.services
    .filter((s) => s.cancelled !== true)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const perPerson = new Map<string, number>();

  const rows = services.map((service): RotaRow => {
    const occurrence = occurrenceOf(service, input.occurrences);
    const here =
      occurrence === null ? [] : assignments.filter((a) => a.occurrenceId === occurrence.id);
    const cells = positions.map((position): RotaCell => {
      const entries = here
        .filter((a) => a.positionId === position.id && a.status !== "cancelled")
        .map((a) => ({ assignmentId: a.id, personId: a.personId, status: a.status }));
      const filled = entries.filter((e) => OCCUPYING.includes(e.status)).length;
      return {
        positionId: position.id,
        entries,
        filled,
        missing: Math.max(0, position.minCount - filled),
        open: position.maxCount === null || filled < position.maxCount,
      };
    });
    for (const personId of new Set(
      cells.flatMap((c) =>
        c.entries.filter((e) => OCCUPYING.includes(e.status)).map((e) => e.personId),
      ),
    )) {
      perPerson.set(personId, (perPerson.get(personId) ?? 0) + 1);
    }
    return {
      service,
      occurrenceId: occurrence?.id ?? null,
      cells,
      missing: cells.reduce((sum, c) => sum + c.missing, 0),
    };
  });

  return {
    rows,
    rowsMissing: rows.filter((r) => r.missing > 0).length,
    missingTotal: rows.reduce((sum, r) => sum + r.missing, 0),
    perPerson,
  };
}

/**
 * The teams the duty rota is made for: every team except the music ones (their duties are planned
 * with the service plan, D-67), by name order of the input.
 */
export function rotaTeams<T extends Pick<Team, "kind">>(teams: readonly T[]): T[] {
  return teams.filter((t) => t.kind !== "music");
}

/** Which team the page opens: the requested one if it is a rota team, else the first of mine, else the first. */
export function pickTeam<T extends { id: string }>(
  teams: readonly T[],
  requested: string | undefined,
  mineIds: ReadonlySet<string>,
): T | null {
  return (
    teams.find((t) => t.id === requested) ??
    teams.find((t) => mineIds.has(t.id)) ??
    teams[0] ??
    null
  );
}
