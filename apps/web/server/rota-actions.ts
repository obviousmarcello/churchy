"use server";

import { revalidatePath } from "next/cache";
import { isContractError, type Ctx, type Repositories } from "@churchy/contracts";
import { todayInBudapest } from "@churchy/hu";
import { planMonthFill, type FillService } from "@/lib/rota/fill";
import { parseMonth } from "@/lib/rota/month";
import { withModule } from "@/server/modules";
import { withPolicy, type PolicyScope } from "@/server/policy";
import { getRequestRepositories } from "@/server/repositories";
import {
  notifyAssignmentDeclined,
  notifyAssignmentsRequested,
  notifySwapAccepted,
  notifySwapRequested,
} from "@/server/rota-notify";
import { rotaNotifyJob } from "@/server/rota-notify-request";
import { getRequestContext } from "@/server/session";
import { loadRotaMonth } from "@/server/rota";
import { getWorkspaceEnv } from "@/server/workspace";
import { loadServices, type UpcomingService } from "@/server/worship";

/**
 * Mutations of the duty rota (*Szolgálati beosztás*, FR-812, D-67 generic part). Each one goes
 * through `withPolicy()` and the `ws.rota` module gate: assigning and filling need
 * `assignment.manage` for the team, swapping needs `rota.swap` (a member of the team), answering a
 * request is the assigned person's own `rota.view`. Rota duties have no plan: `planId` is null.
 */

export type RotaOutcome = "ok" | "invalid" | "notFound";

const ROTA = "ws.rota";
const REVALIDATE = "/munkater/beosztas";

async function guarded<T>(run: () => Promise<T>): Promise<T | "invalid" | "notFound"> {
  try {
    return await run();
  } catch (error) {
    if (isContractError(error, "NOT_FOUND")) return "notFound";
    if (isContractError(error)) return "invalid";
    throw error;
  }
}

/** The team of the rota as the policy resource (church scope, team given). */
const forTeam = withModule(
  ROTA,
  async (_scope: PolicyScope, teamId: string, ..._rest: unknown[]) => {
    const { tenantId } = await getRequestContext();
    return tenantId === undefined ? null : { tenantId, teamId };
  },
);

/** The church as the policy resource. */
const forChurch = withModule(ROTA, async (_scope: PolicyScope, ..._rest: unknown[]) => {
  const { tenantId } = await getRequestContext();
  return tenantId === undefined ? null : { tenantId };
});

/** The assignment's team as the resource; `null` for an assignment that is not there. */
const forAssignment = withModule(
  ROTA,
  async (scope: PolicyScope, id: string, ..._rest: unknown[]) => {
    const { tenantId } = await getRequestContext();
    if (tenantId === undefined) return null;
    const a = await (await getRequestRepositories()).assignments.get(scope.ctx, id);
    return a === null ? null : { tenantId, teamId: a.teamId };
  },
);

/** The service of the schedule with this key and start (the client only names it, never defines it). */
async function findService(
  env: Awaited<ReturnType<typeof getWorkspaceEnv>>,
  key: string,
  startsAt: string,
): Promise<UpcomingService | null> {
  const date = todayInBudapest(new Date(startsAt));
  const services = await loadServices(env, date, date);
  return (
    services.find((s) => s.key === key && Date.parse(s.startsAt) === Date.parse(startsAt)) ?? null
  );
}

async function createFor(
  repos: Repositories,
  ctx: Ctx,
  teamId: string,
  service: Pick<UpcomingService, "locationId" | "serviceType" | "startsAt" | "endsAt">,
  places: readonly { positionId: string; personId: string }[],
): Promise<void> {
  const occurrence = await repos.schedule.ensureOccurrence(ctx, {
    locationId: service.locationId,
    serviceType: service.serviceType,
    startsAt: service.startsAt,
  });
  const created = await repos.assignments.create(
    ctx,
    places.map((p) => ({
      occurrenceId: occurrence.id,
      eventId: null,
      planId: null,
      teamId,
      positionId: p.positionId,
      personId: p.personId,
      startsAt: service.startsAt,
      endsAt: service.endsAt,
    })),
  );
  await notifyAssignmentsRequested(await rotaNotifyJob(ctx, repos), created);
}

/** The leader of the team puts one person on a position of a service. */
export const assignToRota = withPolicy(
  "assignment.manage",
  forTeam,
  async (
    scope,
    teamId: string,
    serviceKey: string,
    startsAt: string,
    positionId: string,
    personId: string,
  ): Promise<RotaOutcome> => {
    const env = await getWorkspaceEnv();
    const service = await findService(env, serviceKey, startsAt);
    if (service === null) return "invalid";
    const result = await guarded(async () => {
      await createFor(env.repos, scope.ctx, teamId, service, [{ positionId, personId }]);
      return "ok" as const;
    });
    if (result === "ok") revalidatePath(REVALIDATE);
    return result;
  },
);

export interface FillOutcome {
  readonly outcome: RotaOutcome;
  readonly filled: number;
  readonly unfilled: number;
}

/** *Hónap kitöltése*: the best-ranked candidates for every missing place of the month (D-67 AC2). */
export const fillRotaMonth = withPolicy(
  "assignment.manage",
  forTeam,
  async (scope, teamId: string, month: string): Promise<FillOutcome> => {
    const env = await getWorkspaceEnv();
    const valid = parseMonth(month, env.today);
    if (valid !== month) return { outcome: "invalid", filled: 0, unfilled: 0 };
    const data = await loadRotaMonth(env, teamId, month);
    if (data.team === null || data.team.id !== teamId) {
      return { outcome: "notFound", filled: 0, unfilled: 0 };
    }
    const active = new Set(data.people.map((p) => p.id));
    const fillServices: FillService[] = data.grid.rows
      .filter((r) => r.missing > 0)
      .map((r) => ({
        key: r.service.key,
        startsAt: r.service.startsAt,
        endsAt: r.service.endsAt,
        date: todayInBudapest(new Date(r.service.startsAt)),
        places: r.cells.map((c) => ({ positionId: c.positionId, missing: c.missing })),
      }));
    const plan = planMonthFill({
      services: fillServices,
      members: data.members.map((m) => ({
        id: m.personId,
        active: active.has(m.personId),
        positionIds: m.positionIds,
        maxPerMonth: m.maxAssignmentsPerMonth,
      })),
      absences: data.absences,
      assignments: data.busy,
    });
    const result = await guarded(async () => {
      for (const row of data.grid.rows) {
        const picks = plan.picks.filter((p) => p.serviceKey === row.service.key);
        if (picks.length > 0) await createFor(env.repos, scope.ctx, teamId, row.service, picks);
      }
      return "ok" as const;
    });
    if (result !== "ok") return { outcome: result, filled: 0, unfilled: plan.unfilled };
    revalidatePath(REVALIDATE);
    return { outcome: "ok", filled: plan.picks.length, unfilled: plan.unfilled };
  },
);

/** The assigned person asks for a swap: the team is told and the first member to accept wins. */
export const requestRotaSwap = withPolicy(
  "rota.swap",
  forAssignment,
  async (scope, id: string): Promise<RotaOutcome> => {
    const repos = await getRequestRepositories();
    const a = await repos.assignments.get(scope.ctx, id);
    if (a === null || a.personId !== scope.ctx.actor.personId) return "invalid";
    const result = await guarded(async () => {
      const swapped = await repos.assignments.requestSwap(scope.ctx, id);
      await notifySwapRequested(await rotaNotifyJob(scope.ctx, repos), swapped);
      return "ok" as const;
    });
    if (result === "ok") revalidatePath("/munkater", "layout");
    return result;
  },
);

/** A member of the team takes over an open swap. */
export const takeOverRotaDuty = withPolicy(
  "rota.swap",
  forAssignment,
  async (scope, id: string): Promise<RotaOutcome> => {
    const me = scope.ctx.actor.personId;
    if (me === null) return "invalid";
    const repos = await getRequestRepositories();
    const original = await repos.assignments.get(scope.ctx, id);
    const result = await guarded(async () => {
      const taken = await repos.assignments.acceptSwap(scope.ctx, id, me);
      if (original !== null) {
        await notifySwapAccepted(await rotaNotifyJob(scope.ctx, repos), original, taken);
      }
      return "ok" as const;
    });
    if (result === "ok") revalidatePath("/munkater", "layout");
    return result;
  },
);

/** *Elfogadom* / *Nem tudok*: the assigned person answers a request of the rota. */
export const respondToRotaDuty = withPolicy(
  "rota.view",
  forChurch,
  async (scope, id: string, accept: boolean): Promise<Exclude<RotaOutcome, "notFound">> => {
    const repos = await getRequestRepositories();
    const a = await repos.assignments.get(scope.ctx, id);
    if (a === null || a.personId !== scope.ctx.actor.personId) return "invalid";
    const result = await guarded(async () => {
      const answered = await repos.assignments.respond(scope.ctx, id, { accept });
      if (!accept) {
        await notifyAssignmentDeclined(await rotaNotifyJob(scope.ctx, repos), answered);
      }
      return "ok" as const;
    });
    if (result === "ok") revalidatePath("/munkater", "layout");
    return result === "notFound" ? "invalid" : result;
  },
);
