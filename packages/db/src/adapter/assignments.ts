/**
 * DB adapter of module `assignments` (`AssignmentRepo`, SDD §24.2, §24.4, D-67): who serves when —
 * with a plan (`plan_id`) or as a generic rota entry (no plan). Internal data: anonymous contexts
 * get empty results.
 *
 * Every status change locks the row (`FOR UPDATE`) and checks the current status under the lock,
 * so of two concurrent answers or swap acceptances exactly one wins and the other gets `CONFLICT`
 * ("first eligible acceptance wins", D-67 AC3). `startsAt` / `endsAt` are denormalized from the
 * occurrence or event for overlap queries.
 *
 * Not here: the request / swap / decline notifications, the signed one-tap answer links (D-67 AC2)
 * and the 3- and 1-day reminders (AC4). They are sent by the server layer through `notify()`
 * (`apps/web/server/rota-notify.ts`, job `rota-reminders`), identically for both adapters; the
 * links are single-use through `jobMarkers`. The candidate ranking is pure logic in
 * `packages/worship`.
 */
import {
  AssignmentInputSchema,
  AssignmentSchema,
  conflict,
  parseInput,
  validationError,
  type Assignment,
  type AssignmentRepo,
  type AssignmentStatus,
} from "@churchy/contracts";
import { and, asc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";
import type { Tx } from "../client";
import {
  assignments,
  events,
  people,
  serviceOccurrences,
  servicePlans,
  teamPositions,
  teams,
} from "../schema";
import {
  asUuid,
  expectRow,
  isoInstant,
  isoInstantOrNull,
  requireUuid,
  type DbAdapterBase,
} from "./base";
import { staffRead } from "./shared";

type Row = typeof assignments.$inferSelect;

const DeclineReasonSchema = AssignmentSchema.shape.declineReason;

export function toAssignment(row: Row): Assignment {
  return {
    id: row.id,
    tenantId: row.tenantId,
    occurrenceId: row.occurrenceId,
    eventId: row.eventId,
    planId: row.planId,
    teamId: row.teamId,
    positionId: row.positionId,
    personId: row.personId,
    startsAt: isoInstant(row.startsAt),
    endsAt: isoInstant(row.endsAt),
    status: row.status as AssignmentStatus, // the pg enum is generated from the contract enum
    requestedByPersonId: row.requestedByPersonId,
    respondedAt: isoInstantOrNull(row.respondedAt),
    declineReason: row.declineReason,
    swapWithPersonId: row.swapWithPersonId,
    createdAt: isoInstant(row.createdAt),
  };
}

export function dbAssignments(base: DbAdapterBase): AssignmentRepo {
  /** The tenant's assignment, locked for the rest of the transaction; NOT_FOUND otherwise. */
  const lockOne = async (tx: Tx, tenantId: string, id: string): Promise<Row> => {
    const uuid = requireUuid(id, "Assignment");
    return expectRow(
      await tx
        .select()
        .from(assignments)
        .where(and(eq(assignments.tenantId, tenantId), eq(assignments.id, uuid)))
        .for("update"),
      "Assignment",
      id,
    );
  };

  /** `NOT_FOUND` unless `id` is a row of the tenant in `table`. */
  const assertOwned = async (
    tx: Tx,
    table:
      | typeof people
      | typeof teams
      | typeof events
      | typeof serviceOccurrences
      | typeof servicePlans,
    tenantId: string,
    id: string | null | undefined,
    entity: string,
  ): Promise<string | null> => {
    if (id === null || id === undefined) return null;
    const uuid = requireUuid(id, entity);
    expectRow(
      await tx
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.tenantId, tenantId), eq(table.id, uuid))),
      entity,
      id,
    );
    return uuid;
  };

  const save = async (tx: Tx, tenantId: string, id: string, set: Partial<Row>) =>
    toAssignment(
      expectRow(
        await tx
          .update(assignments)
          .set(set)
          .where(and(eq(assignments.tenantId, tenantId), eq(assignments.id, id)))
          .returning(),
        "Assignment",
        id,
      ),
    );

  return {
    list(ctx, filter) {
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        const where: SQL[] = [eq(assignments.tenantId, tenantId)];
        for (const [column, given] of [
          [assignments.personId, filter.personId],
          [assignments.teamId, filter.teamId],
          [assignments.occurrenceId, filter.occurrenceId],
          [assignments.eventId, filter.eventId],
        ] as const) {
          if (given === undefined) continue;
          const uuid = asUuid(given);
          if (uuid === null) return [];
          where.push(eq(column, uuid));
        }
        if (filter.statuses !== undefined) {
          if (filter.statuses.length === 0) return [];
          where.push(inArray(assignments.status, filter.statuses));
        }
        // overlaps the window: starts before `to`, ends after `from` (like the mock)
        if (filter.to !== undefined) {
          const to = Date.parse(filter.to);
          if (Number.isNaN(to)) return [];
          where.push(lte(assignments.startsAt, new Date(to).toISOString()));
        }
        if (filter.from !== undefined) {
          const from = Date.parse(filter.from);
          if (Number.isNaN(from)) return [];
          where.push(gte(assignments.endsAt, new Date(from).toISOString()));
        }
        const rows = await tx
          .select()
          .from(assignments)
          .where(and(...where))
          .orderBy(asc(assignments.startsAt), asc(assignments.id));
        return rows.map(toAssignment);
      });
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return staffRead(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const row = (
          await tx
            .select()
            .from(assignments)
            .where(and(eq(assignments.tenantId, tenantId), eq(assignments.id, uuid)))
        )[0];
        return row === undefined ? null : toAssignment(row);
      });
    },
    create(ctx, inputs) {
      return base.write(ctx, async (tx, tenantId) => {
        const parsed = parseInput(AssignmentInputSchema.array(), inputs);
        // Validate every input before writing any (all-or-nothing, also by the transaction).
        const values: (typeof assignments.$inferInsert)[] = [];
        for (const [index, input] of parsed.entries()) {
          const teamId = (await assertOwned(tx, teams, tenantId, input.teamId, "Team"))!;
          const positionUuid = requireUuid(input.positionId, "TeamPosition");
          const position = expectRow(
            await tx
              .select({ teamId: teamPositions.teamId })
              .from(teamPositions)
              .where(and(eq(teamPositions.tenantId, tenantId), eq(teamPositions.id, positionUuid))),
            "TeamPosition",
            input.positionId,
          );
          if (position.teamId !== teamId) {
            throw validationError([
              { path: [index, "positionId"], message: "Position does not belong to the team" },
            ]);
          }
          const personId = (await assertOwned(tx, people, tenantId, input.personId, "Person"))!;
          const occurrenceId = await assertOwned(
            tx,
            serviceOccurrences,
            tenantId,
            input.occurrenceId,
            "ServiceOccurrence",
          );
          const eventId = await assertOwned(tx, events, tenantId, input.eventId, "Event");
          const planId = await assertOwned(tx, servicePlans, tenantId, input.planId, "ServicePlan");
          const requestedBy = await assertOwned(
            tx,
            people,
            tenantId,
            input.requestedByPersonId,
            "Person",
          );
          values.push({
            tenantId,
            occurrenceId,
            eventId,
            planId,
            teamId,
            positionId: positionUuid,
            personId,
            startsAt: input.startsAt,
            endsAt: input.endsAt,
            status: "requested",
            requestedByPersonId: requestedBy ?? asUuid(ctx.actor.personId),
          });
        }
        if (values.length === 0) return [];
        const rows = await tx.insert(assignments).values(values).returning();
        return rows.map(toAssignment);
      });
    },
    respond(ctx, id, response) {
      return base.write(ctx, async (tx, tenantId) => {
        const row = await lockOne(tx, tenantId, id);
        const accept: unknown = response.accept;
        if (typeof accept !== "boolean") {
          throw validationError([{ path: ["accept"], message: "Expected a boolean" }]);
        }
        const declineReason =
          parseInput(DeclineReasonSchema.optional(), response.declineReason) ?? null;
        if (row.status !== "requested") throw conflict("The assignment was already answered");
        return save(tx, tenantId, row.id, {
          status: accept ? "accepted" : "declined",
          declineReason: accept ? null : declineReason,
          respondedAt: new Date().toISOString(),
        });
      });
    },
    requestSwap(ctx, id, swapWithPersonId = null) {
      return base.write(ctx, async (tx, tenantId) => {
        const row = await lockOne(tx, tenantId, id);
        const swapWith = await assertOwned(tx, people, tenantId, swapWithPersonId, "Person");
        if (row.status !== "accepted" && row.status !== "requested") {
          throw conflict("Only requested or accepted assignments can be swapped");
        }
        return save(tx, tenantId, row.id, { status: "swap_requested", swapWithPersonId: swapWith });
      });
    },
    acceptSwap(ctx, id, personId) {
      return base.write(ctx, async (tx, tenantId) => {
        const row = await lockOne(tx, tenantId, id);
        const taker = (await assertOwned(tx, people, tenantId, personId, "Person"))!;
        // under the row lock: the second of two concurrent acceptances sees `cancelled`
        if (row.status !== "swap_requested") throw conflict("The swap is no longer open");
        await save(tx, tenantId, row.id, { status: "cancelled" });
        const now = new Date().toISOString();
        const rows = await tx
          .insert(assignments)
          .values({
            tenantId,
            occurrenceId: row.occurrenceId,
            eventId: row.eventId,
            planId: row.planId,
            teamId: row.teamId,
            positionId: row.positionId,
            personId: taker,
            startsAt: row.startsAt,
            endsAt: row.endsAt,
            status: "accepted",
            requestedByPersonId: row.requestedByPersonId,
            respondedAt: now,
            declineReason: null,
            swapWithPersonId: null,
          })
          .returning();
        return toAssignment(expectRow(rows, "Assignment", "new"));
      });
    },
    cancel(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const row = await lockOne(tx, tenantId, id);
        return save(tx, tenantId, row.id, { status: "cancelled" });
      });
    },
  };
}
