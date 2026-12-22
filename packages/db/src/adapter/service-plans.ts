/**
 * DB adapter of module `servicePlans` (`ServicePlanRepo`, SDD §24.2–§24.3, D-66, D-68): worship
 * plans, their ordered items, templates and comments. Internal data: anonymous contexts get empty
 * results.
 *
 * - A `locked` plan is read-only: every write on it (fields, items, status, delete) is a `CONFLICT`.
 *   The transition rules (who may move draft → in_review → approved) live in `packages/worship`;
 *   this repository persists the result. `approved` stores the approver (the ctx actor's person)
 *   and a snapshot of the items as approved; `locked` stores `locked_at`.
 * - Items are replaced as a list: positions are renumbered 0…n-1, an item keeps its id (and its
 *   comments) when the input names an existing item of the same plan; items left out are deleted
 *   with their comments and attachments.
 * - Templates are a catalog table: `tenant_id` null presets are shared and read-only.
 * - `moveToOccurrence` (*Áthelyezés*, D-63 AC2) re-points the plan and its live assignments at
 *   another occurrence in one transaction; `recordSongUsages` / `listSongUsages` are the
 *   `song_usages` write (when a plan is locked, D-68 AC4) and read side (usage reports, D-70).
 * - Notifications are not sent here: review/approval/mention messages, the batched post-approval
 *   change summary and the auto-lock job live in the server layer (`apps/web/server/worship/`,
 *   `apps/web/server/jobs/workspace/plan-lock.ts`) and go through `notify()` for both adapters.
 */
import {
  ContractError,
  IsoDateSchema,
  PlanCommentInputSchema,
  PlanItemInputSchema,
  PlanStatusSchema,
  PlanTemplateInputSchema,
  ServicePlanInputSchema,
  conflict,
  parseInput,
  type Ctx,
  type MovedPlan,
  type PlanComment,
  type PlanItem,
  type PlanStatus,
  type PlanTemplate,
  type ServicePlan,
  type ServicePlanInput,
  type ServicePlanRepo,
  type SongUsage,
} from "@churchy/contracts";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Tx } from "../client";
import {
  arrangements,
  assignments,
  attachments,
  events,
  people,
  planComments,
  planItems,
  planTemplates,
  serviceOccurrences,
  servicePlans,
  songUsages,
  songs,
} from "../schema";
import { toAssignment } from "./assignments";
import {
  asUuid,
  expectRow,
  isoInstant,
  isoInstantOrNull,
  requireUuid,
  type DbAdapterBase,
} from "./base";
import { expectAll, requireUuids, staffRead } from "./shared";

type PlanRow = typeof servicePlans.$inferSelect;
type ItemRow = typeof planItems.$inferSelect;
type TemplateRow = typeof planTemplates.$inferSelect;
type CommentRow = typeof planComments.$inferSelect;
type UsageRow = typeof songUsages.$inferSelect;

function toUsage(row: UsageRow): SongUsage {
  return {
    id: row.id,
    tenantId: row.tenantId,
    songId: row.songId,
    planId: row.planId,
    occurrenceDate: row.occurrenceDate,
    arrangementId: row.arrangementId,
  };
}

function toPlan(row: PlanRow): ServicePlan {
  return {
    id: row.id,
    tenantId: row.tenantId,
    occurrenceId: row.occurrenceId,
    eventId: row.eventId,
    title: row.title,
    status: row.status as PlanStatus, // the pg enum is generated from PlanStatusSchema
    templateId: row.templateId,
    leaderPersonId: row.leaderPersonId,
    approvedByPersonId: row.approvedByPersonId,
    approvedAt: isoInstantOrNull(row.approvedAt),
    approvedSnapshot: row.approvedSnapshot,
    lockedAt: isoInstantOrNull(row.lockedAt),
    notes: row.notes,
    updatedAt: isoInstant(row.updatedAt),
  };
}

function toItem(row: ItemRow): PlanItem {
  return {
    id: row.id,
    tenantId: row.tenantId,
    planId: row.planId,
    position: row.position,
    type: row.type as PlanItem["type"],
    title: row.title,
    songId: row.songId,
    arrangementId: row.arrangementId,
    keyOverride: row.keyOverride as PlanItem["keyOverride"], // validated on the way in
    verses: row.verses,
    durationS: row.durationS,
    responsiblePersonId: row.responsiblePersonId,
    notes: row.notes,
  };
}

function toTemplate(row: TemplateRow): PlanTemplate {
  return {
    id: row.id,
    tenantId: row.tenantId,
    denomination: row.denomination as PlanTemplate["denomination"],
    serviceType: row.serviceType,
    name: row.name,
    items: row.items,
  };
}

function toComment(row: CommentRow): PlanComment {
  return {
    id: row.id,
    tenantId: row.tenantId,
    planId: row.planId,
    itemId: row.itemId,
    authorPersonId: row.authorPersonId,
    body: row.body,
    mentions: row.mentions,
    resolvedAt: isoInstantOrNull(row.resolvedAt),
    createdAt: isoInstant(row.createdAt),
  };
}

/** The ctx actor's person (authors of comments, approvers); FORBIDDEN without one. */
function actorPerson(ctx: Ctx): string {
  if (ctx.actor.personId === null) {
    throw new ContractError("FORBIDDEN", "The actor has no person record in this tenant");
  }
  return requireUuid(ctx.actor.personId, "Person");
}

const visibleTemplate = (tenantId: string) =>
  or(isNull(planTemplates.tenantId), eq(planTemplates.tenantId, tenantId));

export function dbServicePlans(base: DbAdapterBase): ServicePlanRepo {
  const itemsOf = async (tx: Tx, tenantId: string, planId: string): Promise<PlanItem[]> => {
    const rows = await tx
      .select()
      .from(planItems)
      .where(and(eq(planItems.tenantId, tenantId), eq(planItems.planId, planId)))
      .orderBy(asc(planItems.position), asc(planItems.id));
    return rows.map(toItem);
  };

  /** The tenant's plan, locked for the transaction; `CONFLICT` when it is `locked`. */
  const editablePlan = async (tx: Tx, tenantId: string, id: string): Promise<PlanRow> => {
    const uuid = requireUuid(id, "ServicePlan");
    const row = expectRow(
      await tx
        .select()
        .from(servicePlans)
        .where(and(eq(servicePlans.tenantId, tenantId), eq(servicePlans.id, uuid)))
        .for("update"),
      "ServicePlan",
      id,
    );
    if (row.status === "locked") throw conflict("The plan is locked");
    return row;
  };

  /** `NOT_FOUND` unless every id names a row of the tenant in `table`. */
  const assertPeople = async (tx: Tx, tenantId: string, ids: readonly string[]) => {
    const uuids = requireUuids(ids, "Person");
    if (uuids.length === 0) return;
    const found = await tx
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.tenantId, tenantId), inArray(people.id, uuids)));
    expectAll(found.length, uuids.length, "Person");
  };

  const assertTemplate = async (tx: Tx, tenantId: string, id: string): Promise<TemplateRow> => {
    const uuid = requireUuid(id, "PlanTemplate");
    return expectRow(
      await tx
        .select()
        .from(planTemplates)
        .where(and(visibleTemplate(tenantId), eq(planTemplates.id, uuid))),
      "PlanTemplate",
      id,
    );
  };

  /** Validates the references of a plan input and returns them as uuids. */
  const checkPlanRefs = async (
    tx: Tx,
    tenantId: string,
    data: ReturnType<typeof ServicePlanInputSchema.parse>,
  ) => {
    const occurrenceId =
      data.occurrenceId === null ? null : requireUuid(data.occurrenceId, "ServiceOccurrence");
    const eventId = data.eventId === null ? null : requireUuid(data.eventId, "Event");
    if (occurrenceId !== null) {
      expectRow(
        await tx
          .select({ id: serviceOccurrences.id })
          .from(serviceOccurrences)
          .where(
            and(eq(serviceOccurrences.tenantId, tenantId), eq(serviceOccurrences.id, occurrenceId)),
          ),
        "ServiceOccurrence",
        occurrenceId,
      );
    }
    if (eventId !== null) {
      expectRow(
        await tx
          .select({ id: events.id })
          .from(events)
          .where(and(eq(events.tenantId, tenantId), eq(events.id, eventId))),
        "Event",
        eventId,
      );
    }
    await assertPeople(tx, tenantId, [data.leaderPersonId]);
    const templateId =
      data.templateId === null ? null : (await assertTemplate(tx, tenantId, data.templateId)).id;
    return {
      occurrenceId,
      eventId,
      templateId,
      leaderPersonId: requireUuid(data.leaderPersonId, "Person"),
    };
  };

  /** Create (draft) or update the plan fields; an update of a locked plan is a `CONFLICT`. */
  const savePlan = async (tx: Tx, tenantId: string, input: unknown): Promise<PlanRow> => {
    const { id, ...data } = parseInput(ServicePlanInputSchema, input);
    const refs = await checkPlanRefs(tx, tenantId, { ...data, id });
    const values = { title: data.title, notes: data.notes, ...refs };
    if (id === undefined) {
      const rows = await tx
        .insert(servicePlans)
        .values({ ...values, tenantId })
        .returning();
      return expectRow(rows, "ServicePlan", "new");
    }
    const existing = await editablePlan(tx, tenantId, id);
    const rows = await tx
      .update(servicePlans)
      .set({ ...values, updatedAt: sql`now()` })
      .where(and(eq(servicePlans.tenantId, tenantId), eq(servicePlans.id, existing.id)))
      .returning();
    return expectRow(rows, "ServicePlan", id);
  };

  /** Replaces the items of a (locked-for-update, editable) plan; see the file comment. */
  const writeItems = async (
    tx: Tx,
    tenantId: string,
    plan: PlanRow,
    inputs: unknown,
  ): Promise<PlanItem[]> => {
    const parsed = parseInput(PlanItemInputSchema.array(), inputs);
    const songIds = requireUuids(
      parsed.flatMap((i) => (i.songId === null ? [] : [i.songId])),
      "Song",
    );
    const arrangementIds = requireUuids(
      parsed.flatMap((i) => (i.arrangementId === null ? [] : [i.arrangementId])),
      "Arrangement",
    );
    await assertPeople(
      tx,
      tenantId,
      parsed.flatMap((i) => (i.responsiblePersonId === null ? [] : [i.responsiblePersonId])),
    );
    // the composite FKs also refuse other tenants' rows; checking here keeps the error uniform
    if (songIds.length > 0) {
      const found = await tx
        .select({ id: songs.id })
        .from(songs)
        .where(and(eq(songs.tenantId, tenantId), inArray(songs.id, songIds)));
      expectAll(found.length, songIds.length, "Song");
    }
    if (arrangementIds.length > 0) {
      const found = await tx
        .select({ id: arrangements.id })
        .from(arrangements)
        .where(and(eq(arrangements.tenantId, tenantId), inArray(arrangements.id, arrangementIds)));
      expectAll(found.length, arrangementIds.length, "Arrangement");
    }

    const existing = await tx
      .select({ id: planItems.id })
      .from(planItems)
      .where(and(eq(planItems.tenantId, tenantId), eq(planItems.planId, plan.id)));
    const existingIds = new Set(existing.map((r) => r.id));
    const keep = new Set(
      parsed.flatMap((i) => {
        const id = asUuid(i.id);
        return id !== null && existingIds.has(id) ? [id] : [];
      }),
    );
    const removed = [...existingIds].filter((id) => !keep.has(id));
    if (removed.length > 0) {
      await tx
        .delete(attachments)
        .where(
          and(
            eq(attachments.tenantId, tenantId),
            eq(attachments.ownerType, "plan_item"),
            inArray(attachments.ownerId, removed),
          ),
        );
      await tx
        .delete(planItems)
        .where(
          and(
            eq(planItems.tenantId, tenantId),
            eq(planItems.planId, plan.id),
            keep.size === 0 ? undefined : notInArray(planItems.id, [...keep]),
          ),
        );
    }
    const used = new Set<string>();
    const result: PlanItem[] = [];
    for (const [position, item] of parsed.entries()) {
      const values = {
        position,
        type: item.type,
        title: item.title,
        songId: item.songId === null ? null : requireUuid(item.songId, "Song"),
        arrangementId:
          item.arrangementId === null ? null : requireUuid(item.arrangementId, "Arrangement"),
        keyOverride: item.keyOverride,
        verses: item.verses,
        durationS: item.durationS,
        responsiblePersonId:
          item.responsiblePersonId === null
            ? null
            : requireUuid(item.responsiblePersonId, "Person"),
        notes: item.notes,
      };
      const keepId = asUuid(item.id);
      if (keepId !== null && keep.has(keepId) && !used.has(keepId)) {
        used.add(keepId);
        const rows = await tx
          .update(planItems)
          .set(values)
          .where(and(eq(planItems.tenantId, tenantId), eq(planItems.id, keepId)))
          .returning();
        result.push(toItem(expectRow(rows, "PlanItem", keepId)));
      } else {
        const rows = await tx
          .insert(planItems)
          .values({ ...values, tenantId, planId: plan.id })
          .returning();
        result.push(toItem(expectRow(rows, "PlanItem", "new")));
      }
    }
    await tx
      .update(servicePlans)
      .set({ updatedAt: sql`now()` })
      .where(and(eq(servicePlans.tenantId, tenantId), eq(servicePlans.id, plan.id)));
    return result;
  };

  return {
    list(ctx, filter = {}) {
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        const where: SQL[] = [eq(servicePlans.tenantId, tenantId)];
        if (filter.status !== undefined) where.push(eq(servicePlans.status, filter.status));
        for (const [column, given] of [
          [servicePlans.occurrenceId, filter.occurrenceIds],
          [servicePlans.eventId, filter.eventIds],
        ] as const) {
          if (given === undefined) continue;
          const uuids = given.map((id) => asUuid(id)).filter((id): id is string => id !== null);
          if (uuids.length === 0) return [];
          where.push(inArray(column, uuids));
        }
        const rows = await tx
          .select()
          .from(servicePlans)
          .where(and(...where))
          .orderBy(desc(servicePlans.updatedAt), asc(servicePlans.id));
        return rows.map(toPlan);
      });
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return staffRead(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const row = (
          await tx
            .select()
            .from(servicePlans)
            .where(and(eq(servicePlans.tenantId, tenantId), eq(servicePlans.id, uuid)))
        )[0];
        if (row === undefined) return null;
        return { plan: toPlan(row), items: await itemsOf(tx, tenantId, row.id) };
      });
    },
    upsert(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => toPlan(await savePlan(tx, tenantId, input)));
    },
    createFromTemplate(ctx, templateId, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const template = await assertTemplate(tx, tenantId, templateId);
        const { id: _id, ...rest } = input as ServicePlanInput;
        const plan = await savePlan(tx, tenantId, { ...rest, templateId: template.id });
        const items = await writeItems(tx, tenantId, plan, template.items);
        const fresh = expectRow(
          await tx
            .select()
            .from(servicePlans)
            .where(and(eq(servicePlans.tenantId, tenantId), eq(servicePlans.id, plan.id))),
          "ServicePlan",
          plan.id,
        );
        return { plan: toPlan(fresh), items };
      });
    },
    setItems(ctx, planId, items) {
      return base.write(ctx, async (tx, tenantId) => {
        const plan = await editablePlan(tx, tenantId, planId);
        return writeItems(tx, tenantId, plan, items);
      });
    },
    setStatus(ctx, id, status) {
      return base.write(ctx, async (tx, tenantId) => {
        const plan = await editablePlan(tx, tenantId, id);
        const next = parseInput(PlanStatusSchema, status);
        const values: Partial<typeof servicePlans.$inferInsert> = {
          status: next,
          updatedAt: sql`now()` as unknown as string,
        };
        if (next === "approved") {
          values.approvedByPersonId = actorPerson(ctx);
          values.approvedAt = sql`now()` as unknown as string;
          values.approvedSnapshot = await itemsOf(tx, tenantId, plan.id);
        }
        if (next === "locked") values.lockedAt = sql`now()` as unknown as string;
        const rows = await tx
          .update(servicePlans)
          .set(values)
          .where(and(eq(servicePlans.tenantId, tenantId), eq(servicePlans.id, plan.id)))
          .returning();
        return toPlan(expectRow(rows, "ServicePlan", id));
      });
    },
    delete(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const plan = await editablePlan(tx, tenantId, id);
        // a rota entry outlives its plan (generic rotas have none); attachments have no FK owner
        await tx
          .update(assignments)
          .set({ planId: null })
          .where(and(eq(assignments.tenantId, tenantId), eq(assignments.planId, plan.id)));
        const items = await tx
          .select({ id: planItems.id })
          .from(planItems)
          .where(and(eq(planItems.tenantId, tenantId), eq(planItems.planId, plan.id)));
        await tx.delete(attachments).where(
          and(
            eq(attachments.tenantId, tenantId),
            or(
              and(eq(attachments.ownerType, "plan"), eq(attachments.ownerId, plan.id)),
              items.length === 0
                ? undefined
                : and(
                    eq(attachments.ownerType, "plan_item"),
                    inArray(
                      attachments.ownerId,
                      items.map((i) => i.id),
                    ),
                  ),
            ),
          ),
        );
        // items and comments go with the plan (ON DELETE CASCADE)
        await tx
          .delete(servicePlans)
          .where(and(eq(servicePlans.tenantId, tenantId), eq(servicePlans.id, plan.id)));
      });
    },
    moveToOccurrence(ctx, planId, occurrenceId) {
      return base.write(ctx, async (tx, tenantId): Promise<MovedPlan> => {
        const plan = await editablePlan(tx, tenantId, planId);
        if (plan.occurrenceId === null) throw conflict("Only the plan of a service can be moved");
        const targetId = requireUuid(occurrenceId, "ServiceOccurrence");
        const occurrenceRows = await tx
          .select()
          .from(serviceOccurrences)
          .where(
            and(
              eq(serviceOccurrences.tenantId, tenantId),
              inArray(serviceOccurrences.id, [targetId, plan.occurrenceId]),
            ),
          );
        const target = occurrenceRows.find((o) => o.id === targetId);
        const from = occurrenceRows.find((o) => o.id === plan.occurrenceId);
        if (target === undefined)
          throw new ContractError("NOT_FOUND", "ServiceOccurrence not found");
        if (from === undefined) throw new ContractError("NOT_FOUND", "ServiceOccurrence not found");
        const taken = await tx
          .select({ id: servicePlans.id })
          .from(servicePlans)
          .where(
            and(
              eq(servicePlans.tenantId, tenantId),
              eq(servicePlans.occurrenceId, targetId),
              ne(servicePlans.id, plan.id),
            ),
          );
        if (taken.length > 0) throw conflict("The target service already has a plan");
        const shift =
          Date.parse(isoInstant(target.startsAt)) - Date.parse(isoInstant(from.startsAt));
        const rows = await tx
          .select()
          .from(assignments)
          .where(
            and(
              eq(assignments.tenantId, tenantId),
              eq(assignments.occurrenceId, from.id),
              or(isNull(assignments.planId), eq(assignments.planId, plan.id)),
              notInArray(assignments.status, ["cancelled", "declined"]),
            ),
          )
          .for("update");
        const moved = [];
        for (const row of rows) {
          const updated = await tx
            .update(assignments)
            .set({
              occurrenceId: targetId,
              startsAt: new Date(Date.parse(isoInstant(row.startsAt)) + shift).toISOString(),
              endsAt: new Date(Date.parse(isoInstant(row.endsAt)) + shift).toISOString(),
            })
            .where(and(eq(assignments.tenantId, tenantId), eq(assignments.id, row.id)))
            .returning();
          moved.push(toAssignment(expectRow(updated, "Assignment", row.id)));
        }
        const planRows = await tx
          .update(servicePlans)
          .set({ occurrenceId: targetId, updatedAt: sql`now()` })
          .where(and(eq(servicePlans.tenantId, tenantId), eq(servicePlans.id, plan.id)))
          .returning();
        return { plan: toPlan(expectRow(planRows, "ServicePlan", planId)), assignments: moved };
      });
    },
    recordSongUsages(ctx, planId, occurrenceDate) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(planId, "ServicePlan");
        const date = parseInput(IsoDateSchema, occurrenceDate);
        const plan = expectRow(
          await tx
            .select()
            .from(servicePlans)
            .where(and(eq(servicePlans.tenantId, tenantId), eq(servicePlans.id, uuid)))
            .for("update"),
          "ServicePlan",
          planId,
        );
        if (plan.status !== "locked") {
          throw conflict("Song usages are written when a plan is locked");
        }
        const items = await itemsOf(tx, tenantId, plan.id);
        const values: (typeof songUsages.$inferInsert)[] = [];
        for (const item of items) {
          if (item.songId === null || values.some((v) => v.songId === item.songId)) continue;
          values.push({
            tenantId,
            planId: plan.id,
            songId: item.songId,
            occurrenceDate: date,
            arrangementId: item.arrangementId,
          });
        }
        await tx
          .delete(songUsages)
          .where(and(eq(songUsages.tenantId, tenantId), eq(songUsages.planId, plan.id)));
        if (values.length === 0) return [];
        const rows = await tx.insert(songUsages).values(values).returning();
        return rows.map(toUsage);
      });
    },
    listSongUsages(ctx, range, filter = {}) {
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        const from = parseInput(IsoDateSchema, range.from);
        const to = parseInput(IsoDateSchema, range.to);
        const songId = filter.songId === undefined ? undefined : asUuid(filter.songId);
        if (songId === null) return [];
        const rows = await tx
          .select()
          .from(songUsages)
          .where(
            and(
              eq(songUsages.tenantId, tenantId),
              gte(songUsages.occurrenceDate, from),
              lte(songUsages.occurrenceDate, to),
              songId === undefined ? undefined : eq(songUsages.songId, songId),
            ),
          )
          .orderBy(asc(songUsages.occurrenceDate), asc(songUsages.id));
        return rows.map(toUsage);
      });
    },

    listTemplates(ctx, serviceType) {
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        const rows = await tx
          .select()
          .from(planTemplates)
          .where(
            and(
              visibleTemplate(tenantId),
              serviceType === undefined ? undefined : eq(planTemplates.serviceType, serviceType),
            ),
          )
          .orderBy(asc(planTemplates.name), asc(planTemplates.id));
        return rows.map(toTemplate);
      });
    },
    upsertTemplate(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(PlanTemplateInputSchema, input);
        if (id === undefined) {
          const rows = await tx
            .insert(planTemplates)
            .values({ ...data, tenantId })
            .returning();
          return toTemplate(expectRow(rows, "PlanTemplate", "new"));
        }
        // presets (tenant_id null) and other tenants' templates never match: NOT_FOUND
        const uuid = requireUuid(id, "PlanTemplate");
        const rows = await tx
          .update(planTemplates)
          .set(data)
          .where(and(eq(planTemplates.tenantId, tenantId), eq(planTemplates.id, uuid)))
          .returning();
        return toTemplate(expectRow(rows, "PlanTemplate", id));
      });
    },

    listComments(ctx, planId) {
      const uuid = asUuid(planId);
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        if (uuid === null) return [];
        const rows = await tx
          .select()
          .from(planComments)
          .where(and(eq(planComments.tenantId, tenantId), eq(planComments.planId, uuid)))
          .orderBy(asc(planComments.createdAt), asc(planComments.id));
        return rows.map(toComment);
      });
    },
    addComment(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(PlanCommentInputSchema, input);
        const planId = requireUuid(data.planId, "ServicePlan");
        expectRow(
          await tx
            .select({ id: servicePlans.id })
            .from(servicePlans)
            .where(and(eq(servicePlans.tenantId, tenantId), eq(servicePlans.id, planId))),
          "ServicePlan",
          data.planId,
        );
        const itemId = data.itemId === null ? null : requireUuid(data.itemId, "PlanItem");
        if (itemId !== null) {
          expectRow(
            await tx
              .select({ id: planItems.id })
              .from(planItems)
              .where(
                and(
                  eq(planItems.tenantId, tenantId),
                  eq(planItems.planId, planId),
                  eq(planItems.id, itemId),
                ),
              ),
            "PlanItem",
            itemId,
          );
        }
        const mentions = requireUuids(data.mentions, "Person");
        await assertPeople(tx, tenantId, mentions);
        const rows = await tx
          .insert(planComments)
          .values({
            tenantId,
            planId,
            itemId,
            authorPersonId: actorPerson(ctx),
            body: data.body,
            mentions,
          })
          .returning();
        return toComment(expectRow(rows, "PlanComment", "new"));
      });
    },
    setCommentResolved(ctx, id, resolved) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, "PlanComment");
        const rows = await tx
          .update(planComments)
          .set({ resolvedAt: resolved ? sql`now()` : null })
          .where(and(eq(planComments.tenantId, tenantId), eq(planComments.id, uuid)))
          .returning();
        return toComment(expectRow(rows, "PlanComment", id));
      });
    },
  };
}
