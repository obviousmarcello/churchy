/**
 * DB adapter of module `teams` (`TeamRepo`, SDD §21.1, D-51): teams, their positions and the
 * memberships of people. Internal data: anonymous contexts get empty results.
 *
 * Deleting a team removes its positions and memberships (FK cascade) and detaches the optional
 * team references of bookings, booking series, events and calendars; a team that is still
 * referenced by an assignment is a `CONFLICT`.
 */
import {
  ContractError,
  TeamInputSchema,
  TeamMemberInputSchema,
  TeamPositionInputSchema,
  conflict,
  parseInput,
  validationError,
  type Team,
  type TeamKind,
  type TeamMember,
  type TeamPosition,
  type TeamRepo,
} from "@churchy/contracts";
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client";
import {
  bookingSeries,
  bookings,
  calendars,
  events,
  people,
  teamMembers,
  teamPositions,
  teams,
} from "../schema";
import { asUuid, expectRow, requireUuid, type DbAdapterBase } from "./base";
import { isPgState, requireUuids, staffRead } from "./shared";

type TeamRow = typeof teams.$inferSelect;
type PositionRow = typeof teamPositions.$inferSelect;
type MemberRow = typeof teamMembers.$inferSelect;

function toTeam(row: TeamRow): Team {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    kind: row.kind as TeamKind, // the pg enum is generated from TeamKindSchema
    description: row.description,
    calendarId: row.calendarId,
  };
}

function toPosition(row: PositionRow): TeamPosition {
  return {
    id: row.id,
    tenantId: row.tenantId,
    teamId: row.teamId,
    name: row.name,
    sort: row.sort,
    minCount: row.minCount,
    maxCount: row.maxCount,
  };
}

function toMember(row: MemberRow): TeamMember {
  return {
    tenantId: row.tenantId,
    teamId: row.teamId,
    personId: row.personId,
    isLeader: row.isLeader,
    positionIds: row.positionIds,
    maxAssignmentsPerMonth: row.maxAssignmentsPerMonth,
    notes: row.notes,
  };
}

export function dbTeams(base: DbAdapterBase): TeamRepo {
  const findTeam = async (tx: Tx, tenantId: string, id: string): Promise<TeamRow | undefined> =>
    (
      await tx
        .select()
        .from(teams)
        .where(and(eq(teams.tenantId, tenantId), eq(teams.id, id)))
    )[0];

  /** `NOT_FOUND` unless the team belongs to the tenant. */
  const requireTeam = async (tx: Tx, tenantId: string, id: string): Promise<string> => {
    const uuid = requireUuid(id, "Team");
    expectRow(
      await tx
        .select({ id: teams.id })
        .from(teams)
        .where(and(eq(teams.tenantId, tenantId), eq(teams.id, uuid))),
      "Team",
      id,
    );
    return uuid;
  };

  return {
    list(ctx) {
      return staffRead(base, ctx, [], async (tx, tenantId) =>
        (
          await tx
            .select()
            .from(teams)
            .where(eq(teams.tenantId, tenantId))
            .orderBy(asc(teams.name), asc(teams.id))
        ).map(toTeam),
      );
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return staffRead(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const row = await findTeam(tx, tenantId, uuid);
        return row === undefined ? null : toTeam(row);
      });
    },
    upsert(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(TeamInputSchema, input);
        const values = {
          name: data.name,
          kind: data.kind,
          description: data.description,
          calendarId: data.calendarId === null ? null : requireUuid(data.calendarId, "Calendar"),
        };
        if (id === undefined) {
          const rows = await tx
            .insert(teams)
            .values({ ...values, tenantId })
            .returning();
          return toTeam(expectRow(rows, "Team", "new"));
        }
        const uuid = requireUuid(id, "Team");
        const rows = await tx
          .update(teams)
          .set(values)
          .where(and(eq(teams.tenantId, tenantId), eq(teams.id, uuid)))
          .returning();
        return toTeam(expectRow(rows, "Team", id));
      });
    },
    delete(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = await requireTeam(tx, tenantId, id);
        // Optional team references of the workspace tables are detached, not blocking.
        for (const table of [bookings, bookingSeries, events, calendars]) {
          await tx
            .update(table)
            .set({ teamId: null })
            .where(and(eq(table.tenantId, tenantId), eq(table.teamId, uuid)));
        }
        try {
          await tx.delete(teams).where(and(eq(teams.tenantId, tenantId), eq(teams.id, uuid)));
        } catch (error) {
          if (isPgState(error, "23503")) throw conflict("The team is still in use");
          throw error;
        }
      });
    },

    listPositions(ctx, teamId) {
      const uuid = asUuid(teamId);
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        if (uuid === null) return [];
        const rows = await tx
          .select()
          .from(teamPositions)
          .where(and(eq(teamPositions.tenantId, tenantId), eq(teamPositions.teamId, uuid)))
          .orderBy(asc(teamPositions.sort), asc(teamPositions.name), asc(teamPositions.id));
        return rows.map(toPosition);
      });
    },
    upsertPosition(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(TeamPositionInputSchema, input);
        const teamId = await requireTeam(tx, tenantId, data.teamId);
        const values = {
          teamId,
          name: data.name,
          sort: data.sort,
          minCount: data.minCount,
          maxCount: data.maxCount,
        };
        if (id === undefined) {
          const rows = await tx
            .insert(teamPositions)
            .values({ ...values, tenantId })
            .returning();
          return toPosition(expectRow(rows, "TeamPosition", "new"));
        }
        const uuid = requireUuid(id, "TeamPosition");
        const rows = await tx
          .update(teamPositions)
          .set(values)
          .where(and(eq(teamPositions.tenantId, tenantId), eq(teamPositions.id, uuid)))
          .returning();
        return toPosition(expectRow(rows, "TeamPosition", id));
      });
    },
    deletePosition(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, "TeamPosition");
        const rows = await tx
          .select({ id: teamPositions.id })
          .from(teamPositions)
          .where(and(eq(teamPositions.tenantId, tenantId), eq(teamPositions.id, uuid)));
        expectRow(rows, "TeamPosition", id);
        await tx
          .update(teamMembers)
          .set({ positionIds: sql`array_remove(${teamMembers.positionIds}, ${uuid}::uuid)` })
          .where(
            and(
              eq(teamMembers.tenantId, tenantId),
              sql`${uuid}::uuid = any(${teamMembers.positionIds})`,
            ),
          );
        try {
          await tx
            .delete(teamPositions)
            .where(and(eq(teamPositions.tenantId, tenantId), eq(teamPositions.id, uuid)));
        } catch (error) {
          if (isPgState(error, "23503")) throw conflict("The position is still in use");
          throw error;
        }
      });
    },

    listMembers(ctx, filter) {
      const teamId = filter.teamId === undefined ? undefined : asUuid(filter.teamId);
      const personId = filter.personId === undefined ? undefined : asUuid(filter.personId);
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        if (teamId === null || personId === null) return []; // a non-uuid names no row
        const where: SQL[] = [eq(teamMembers.tenantId, tenantId)];
        if (teamId !== undefined) where.push(eq(teamMembers.teamId, teamId));
        if (personId !== undefined) where.push(eq(teamMembers.personId, personId));
        const rows = await tx
          .select()
          .from(teamMembers)
          .where(and(...where))
          .orderBy(asc(teamMembers.teamId), asc(teamMembers.personId));
        return rows.map(toMember);
      });
    },
    upsertMember(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(TeamMemberInputSchema, input);
        const teamId = await requireTeam(tx, tenantId, data.teamId);
        const personId = requireUuid(data.personId, "Person");
        expectRow(
          await tx
            .select({ id: people.id })
            .from(people)
            .where(and(eq(people.tenantId, tenantId), eq(people.id, personId))),
          "Person",
          data.personId,
        );
        const positionIds = [...new Set(data.positionIds)];
        if (positionIds.length > 0) {
          const uuids = positionIds.map((p) => asUuid(p));
          const valid = uuids.filter((p): p is string => p !== null);
          const owned = valid.length
            ? await tx
                .select({ id: teamPositions.id })
                .from(teamPositions)
                .where(
                  and(
                    eq(teamPositions.tenantId, tenantId),
                    eq(teamPositions.teamId, teamId),
                    inArray(teamPositions.id, valid),
                  ),
                )
            : [];
          const ownedIds = new Set(owned.map((p) => p.id));
          const bad = uuids.findIndex((p) => p === null || !ownedIds.has(p));
          if (bad !== -1) {
            throw validationError([
              { path: ["positionIds", bad], message: "Position does not belong to the team" },
            ]);
          }
        }
        const values = {
          isLeader: data.isLeader,
          positionIds: requireUuids(positionIds, "TeamPosition"),
          maxAssignmentsPerMonth: data.maxAssignmentsPerMonth,
          notes: data.notes,
        };
        const rows = await tx
          .insert(teamMembers)
          .values({ ...values, tenantId, teamId, personId })
          .onConflictDoUpdate({ target: [teamMembers.teamId, teamMembers.personId], set: values })
          .returning();
        return toMember(expectRow(rows, "TeamMember", "new"));
      });
    },
    removeMember(ctx, teamId, personId) {
      return base.write(ctx, async (tx, tenantId) => {
        const team = asUuid(teamId);
        const person = asUuid(personId);
        if (team === null || person === null) {
          throw new ContractError("NOT_FOUND", "TeamMember not found", {
            details: { entity: "TeamMember" },
          });
        }
        const rows = await tx
          .delete(teamMembers)
          .where(
            and(
              eq(teamMembers.tenantId, tenantId),
              eq(teamMembers.teamId, team),
              eq(teamMembers.personId, person),
            ),
          )
          .returning({ id: teamMembers.teamId });
        expectRow(rows, "TeamMember", `${teamId}/${personId}`);
      });
    },
  };
}
