import type {
  Absence,
  Assignment,
  Person,
  Team,
  TeamMember,
  TeamPosition,
} from "@churchy/contracts";
import { dayWindow } from "@churchy/events";
import { addDays, formatPersonName, todayInBudapest } from "@churchy/hu";
import { can } from "@churchy/policy";
import { rankCandidates, type Candidate, type RankAssignment } from "@/lib/worship/ranking";
import {
  buildRotaGrid,
  pickTeam,
  rotaTeams,
  type RotaGrid,
  type RotaOccurrence,
  type RotaPosition,
} from "@/lib/rota/grid";
import { monthBounds } from "@/lib/rota/month";
import type { WorkspaceEnv } from "@/server/workspace";
import { loadServices, type UpcomingService } from "@/server/worship";

/**
 * Loader of the duty rota (*Szolgálati beosztás*, FR-812, D-67 generic part). Everything goes
 * through the repository interfaces; who may assign or swap is decided by `can()`.
 */

/** Statuses that make a person busy at that time. */
const BUSY = ["requested", "accepted", "swap_requested"] as const;

export interface RotaMonth {
  readonly teams: readonly Team[];
  readonly team: Team | null;
  readonly month: string;
  readonly positions: readonly TeamPosition[];
  readonly members: readonly TeamMember[];
  readonly services: readonly UpcomingService[];
  readonly occurrences: readonly RotaOccurrence[];
  readonly assignments: readonly Assignment[];
  /** Assignments of any team in the month (busy times for the ranking). */
  readonly busy: readonly Assignment[];
  readonly absences: readonly Absence[];
  readonly people: readonly Person[];
  readonly grid: RotaGrid;
  /** Whether the actor may put people on this team's positions. */
  readonly manage: boolean;
  /** Whether the actor is a member of this team (may swap and take over). */
  readonly isMember: boolean;
  readonly personName: (personId: string | null) => string;
}

/** The month of one rota team; `null` team when the church has none. */
export async function loadRotaMonth(
  env: WorkspaceEnv,
  requestedTeamId: string | undefined,
  month: string,
): Promise<RotaMonth> {
  const { repos, ctx, actor, tenantId, me } = env;
  const { from, to } = monthBounds(month);
  const [allTeams, myMemberships, people] = await Promise.all([
    repos.teams.list(ctx),
    me?.personId ? repos.teams.listMembers(ctx, { personId: me.personId }) : Promise.resolve([]),
    repos.people.list(ctx, { active: true }),
  ]);
  const teams = rotaTeams(allTeams);
  const team = pickTeam(teams, requestedTeamId, new Set(myMemberships.map((m) => m.teamId)));
  const nameOf = new Map(
    people.map((p) => [
      p.id,
      formatPersonName({ familyName: p.familyName, givenName: p.givenName }),
    ]),
  );
  const personName = (personId: string | null) => (personId ? (nameOf.get(personId) ?? "") : "");

  const empty: RotaMonth = {
    teams,
    team,
    month,
    positions: [],
    members: [],
    services: [],
    occurrences: [],
    assignments: [],
    busy: [],
    absences: [],
    people,
    grid: buildRotaGrid({ services: [], occurrences: [], positions: [], assignments: [] }),
    manage: false,
    isMember: false,
    personName,
  };
  if (team === null) return empty;

  const window = dayWindow(addDays(from, -1), addDays(to, 1));
  const [positions, members, services, occurrences, busy, absences] = await Promise.all([
    repos.teams.listPositions(ctx, team.id),
    repos.teams.listMembers(ctx, { teamId: team.id }),
    loadServices(env, from, to),
    repos.schedule.listOccurrences(ctx, window),
    repos.assignments.list(ctx, { ...window, statuses: [...BUSY] }),
    repos.absences.list(ctx, { from, to, statuses: ["approved"] }),
  ]);
  const assignments = (await repos.assignments.list(ctx, { teamId: team.id, ...window })).filter(
    (a) => a.status !== "cancelled",
  );
  const rotaPositions: RotaPosition[] = positions.map((p) => ({
    id: p.id,
    name: p.name,
    minCount: p.minCount,
    maxCount: p.maxCount,
  }));
  const grid = buildRotaGrid({
    services,
    occurrences,
    positions: rotaPositions,
    assignments,
  });
  return {
    teams,
    team,
    month,
    positions,
    members,
    services,
    occurrences,
    assignments,
    busy,
    absences,
    people,
    grid,
    manage: can(actor, "assignment.manage", { tenantId, teamId: team.id }),
    isMember: me?.personId != null && members.some((m) => m.personId === me.personId),
    personName,
  };
}

/** The ranked candidates for one position of one service (D-67 AC1), best first, who is already on it left out. */
export function rotaCandidates(
  data: Pick<RotaMonth, "members" | "people" | "absences" | "busy" | "assignments">,
  place: {
    positionId: string;
    startsAt: string;
    endsAt: string;
    takenPersonIds: readonly string[];
  },
): Candidate[] {
  const active = new Set(data.people.map((p) => p.id));
  const pool: readonly RankAssignment[] = data.busy;
  return rankCandidates({
    positionId: place.positionId,
    startsAt: place.startsAt,
    endsAt: place.endsAt,
    date: todayInBudapest(new Date(place.startsAt)),
    members: data.members.map((m) => ({
      id: m.personId,
      active: active.has(m.personId),
      positionIds: m.positionIds,
      maxPerMonth: m.maxAssignmentsPerMonth,
    })),
    absences: data.absences,
    assignments: pool,
  }).filter((c) => !place.takenPersonIds.includes(c.personId));
}
