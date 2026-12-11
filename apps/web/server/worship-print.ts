import { formatPersonName } from "@churchy/hu";
import { can } from "@churchy/policy";
import type { PlanItem, ServicePlan } from "@churchy/contracts";
import {
  canViewPlan,
  hymnalRefLabels,
  planAssignments,
  planViewResources,
  planWhen,
} from "@/server/worship";
import type { WorkspaceEnv } from "@/server/workspace";

/**
 * Data of the printable plan views (D-70): the team sheet and the congregation hymn-number board.
 * Both use the same load, so a plan the actor may not view is `null` (404) for either, and the
 * internal notes only reach the sheet of someone who may edit the plan.
 */

export interface SheetItem {
  readonly id: string;
  readonly type: PlanItem["type"];
  readonly title: string;
  /** Start of the item as an instant (rendered with `FormattedTime`), null without a service time. */
  readonly startsAt: string | null;
  readonly durationS: number | null;
  /** `ÉE 101`-style labels of a song item. */
  readonly hymnalRefs: string[];
  /** Key of the chosen arrangement (English note name, rendered with `formatChord`). */
  readonly key: string | null;
  readonly verses: string | null;
  readonly responsible: string;
  /** Item notes; empty for actors who may not edit the plan. */
  readonly notes: string | null;
  readonly isSong: boolean;
}

export interface SheetTeam {
  readonly position: string;
  readonly people: string[];
}

export interface BoardRef {
  readonly abbreviation: string;
  readonly number: string;
}

export interface BoardEntry {
  readonly id: string;
  readonly title: string;
  readonly refs: BoardRef[];
  readonly verses: string | null;
}

export interface PlanSheet {
  readonly plan: ServicePlan;
  readonly startsAt: string | null;
  readonly locationName: string | null;
  readonly leader: string;
  readonly items: SheetItem[];
  readonly team: SheetTeam[];
  readonly board: BoardEntry[];
  /** Plan-level notes; null for actors who may not edit the plan. */
  readonly notes: string | null;
  readonly totalSeconds: number;
}

/** The plan prepared for print, or `null` when it does not exist or the actor may not view it. */
export async function loadPlanSheet(env: WorkspaceEnv, id: string): Promise<PlanSheet | null> {
  const { repos, ctx, actor, tenantId } = env;
  const loaded = await repos.servicePlans.get(ctx, id);
  if (loaded === null) return null;
  const { plan, items } = loaded;
  const assignments = await planAssignments(repos, ctx, plan);
  if (!canViewPlan(actor, planViewResources(tenantId, assignments))) return null;
  const mayEdit = can(actor, "servicePlan.edit", { tenantId, teamId: null });

  const [when, songs, hymnals, people, teams] = await Promise.all([
    planWhen(env, plan),
    repos.songs.search(ctx),
    repos.songs.listHymnals(ctx),
    repos.people.list(ctx, {}),
    repos.teams.list(ctx),
  ]);
  const songById = new Map(songs.map((s) => [s.id, s]));
  const name = new Map(
    people.map((p) => [
      p.id,
      formatPersonName({ familyName: p.familyName, givenName: p.givenName }),
    ]),
  );
  const personName = (pid: string | null) => (pid ? (name.get(pid) ?? "") : "");

  const usedSongIds = [...new Set(items.flatMap((i) => (i.songId ? [i.songId] : [])))];
  const arrangements = new Map(
    await Promise.all(
      usedSongIds.map(async (sid) => [sid, await repos.songs.listArrangements(ctx, sid)] as const),
    ),
  );
  const keyOf = (item: PlanItem): string | null => {
    if (item.keyOverride) return item.keyOverride;
    if (!item.songId) return null;
    const arrs = arrangements.get(item.songId) ?? [];
    const chosen =
      arrs.find((a) => a.id === item.arrangementId) ?? arrs.find((a) => a.isDefault) ?? arrs[0];
    return chosen?.musicalKey ?? null;
  };

  let elapsed = 0;
  const startMs = when.startsAt === null ? null : Date.parse(when.startsAt);
  const sheetItems: SheetItem[] = items.map((i) => {
    const song = i.songId ? songById.get(i.songId) : undefined;
    const row: SheetItem = {
      id: i.id,
      type: i.type,
      title: i.title,
      startsAt: startMs === null ? null : new Date(startMs + elapsed * 1000).toISOString(),
      durationS: i.durationS,
      hymnalRefs: song ? hymnalRefLabels(song, hymnals) : [],
      key: keyOf(i),
      verses: i.verses,
      responsible: personName(i.responsiblePersonId),
      notes: mayEdit ? i.notes : null,
      isSong: song !== undefined,
    };
    elapsed += i.durationS ?? 0;
    return row;
  });

  const board: BoardEntry[] = items.flatMap((i) => {
    const song = i.songId ? songById.get(i.songId) : undefined;
    if (!song) return [];
    const refs = song.hymnalRefs.flatMap((r) => {
      const h = hymnals.find((x) => x.id === r.hymnalId);
      return h ? [{ abbreviation: h.abbreviation, number: r.number }] : [];
    });
    return [{ id: i.id, title: song.title, refs, verses: i.verses }];
  });

  const live = assignments.filter((a) => a.status === "accepted" || a.status === "requested");
  const team: SheetTeam[] = [];
  for (const t of teams) {
    const rows = live.filter((a) => a.teamId === t.id);
    if (rows.length === 0) continue;
    const positions = await repos.teams.listPositions(ctx, t.id);
    for (const pos of positions) {
      const who = rows.filter((a) => a.positionId === pos.id).map((a) => personName(a.personId));
      if (who.length > 0) team.push({ position: `${t.name} – ${pos.name}`, people: who });
    }
  }

  return {
    plan,
    startsAt: when.startsAt,
    locationName: when.locationName,
    leader: personName(plan.leaderPersonId),
    items: sheetItems,
    team,
    board,
    notes: mayEdit ? plan.notes : null,
    totalSeconds: elapsed,
  };
}
