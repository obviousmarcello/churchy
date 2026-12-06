/**
 * Bulk-assign a month (D-67 AC2, SDD §24.4): fills the missing places of a team's rota with the
 * best-ranked candidates, service by service in time order. Every pick counts for the next one
 * (nobody is put on two overlapping services, the fair rotation moves on), so the result is the
 * same a leader would get by assigning one place after the other. Pure.
 */
import {
  rankCandidates,
  type RankAbsence,
  type RankAssignment,
  type RankPerson,
} from "@/lib/worship/ranking";

export interface FillService {
  readonly key: string;
  readonly startsAt: string;
  readonly endsAt: string;
  /** Civil date of the service in Europe/Budapest. */
  readonly date: string;
  /** People already on the service, per position (counted as busy for the others). */
  readonly places: readonly { readonly positionId: string; readonly missing: number }[];
}

export interface FillPick {
  readonly serviceKey: string;
  readonly positionId: string;
  readonly personId: string;
}

export interface FillResult {
  readonly picks: readonly FillPick[];
  /** Places nobody could take (no eligible candidate left). */
  readonly unfilled: number;
}

export function planMonthFill(input: {
  readonly services: readonly FillService[];
  readonly members: readonly RankPerson[];
  readonly absences: readonly RankAbsence[];
  /** Assignments that count (requested, accepted, swap requested), of any team. */
  readonly assignments: readonly RankAssignment[];
}): FillResult {
  const pool: RankAssignment[] = [...input.assignments];
  const picks: FillPick[] = [];
  let unfilled = 0;
  const ordered = [...input.services].sort(
    (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
  );
  for (const service of ordered) {
    for (const place of service.places) {
      for (let i = 0; i < place.missing; i++) {
        const best = rankCandidates({
          positionId: place.positionId,
          startsAt: service.startsAt,
          endsAt: service.endsAt,
          date: service.date,
          members: input.members,
          absences: input.absences,
          assignments: pool,
        })[0];
        if (best === undefined) {
          unfilled += 1;
          continue;
        }
        picks.push({
          serviceKey: service.key,
          positionId: place.positionId,
          personId: best.personId,
        });
        pool.push({ personId: best.personId, startsAt: service.startsAt, endsAt: service.endsAt });
      }
    }
  }
  return { picks, unfilled };
}
