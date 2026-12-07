/**
 * DB adapter of module `schedule` (`ScheduleRepo`, SDD §8.2, §9, §24.1, D-08/D-22): periods,
 * weekly rules and exceptions (all public data) and the lazily materialized service occurrences
 * (internal). Referenced ids (`periodId`, `locationId`, `ruleId`, `exceptionId`) must belong to
 * the ctx tenant: the tenant-consistent composite foreign keys reject anything else (`NOT_FOUND`).
 */
import {
  EnsureOccurrenceInputSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  SchedulePeriodInputSchema,
  ServiceExceptionInputSchema,
  ServiceOccurrenceSchema,
  ServiceRuleInputSchema,
  isAnonymous,
  parseInput,
  type DateRange,
  type SchedulePeriod,
  type ScheduleRepo,
  type ServiceException,
  type ServiceOccurrence,
  type ServiceRule,
} from "@churchy/contracts";
import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import type { Tx } from "../client";
import {
  schedulePeriods,
  serviceExceptions,
  serviceOccurrences,
  serviceRules,
  locations,
} from "../schema";
import { asUuid, expectRow, isoInstant, requireUuid, type DbAdapterBase } from "./base";

const PERIOD = "SchedulePeriod";
const RULE = "ServiceRule";
const EXCEPTION = "ServiceException";
const OCCURRENCE = "ServiceOccurrence";
const LOCATION = "Location";

/** `time` columns come back as `HH:mm:ss`; the contract uses `HH:mm`. */
const hhmm = (time: string): string => time.slice(0, 5);
const hhmmOrNull = (time: string | null): string | null => (time === null ? null : hhmm(time));

function toPeriod(row: typeof schedulePeriods.$inferSelect): SchedulePeriod {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    validFrom: row.validFrom,
    validTo: row.validTo,
    yearly: row.yearly,
    priority: row.priority,
  };
}

function toRule(row: typeof serviceRules.$inferSelect): ServiceRule {
  return {
    id: row.id,
    tenantId: row.tenantId,
    periodId: row.periodId,
    locationId: row.locationId,
    weekday: row.weekday as ServiceRule["weekday"], // checked 1..7 by the table
    nthWeek: row.nthWeek as ServiceRule["nthWeek"], // checked 1..5, -1 by the table
    time: hhmm(row.time),
    durationMin: row.durationMin,
    serviceType: row.serviceType,
    language: row.language,
    title: row.title,
    note: row.note,
    livestream: row.livestream,
  };
}

function toException(row: typeof serviceExceptions.$inferSelect): ServiceException {
  return {
    id: row.id,
    tenantId: row.tenantId,
    locationId: row.locationId,
    date: row.date,
    kind: row.kind as ServiceException["kind"], // the pg enum is generated from the contract enum
    ruleId: row.ruleId,
    time: hhmmOrNull(row.time),
    serviceType: row.serviceType,
    note: row.note,
    reason: row.reason,
  };
}

function toOccurrence(row: typeof serviceOccurrences.$inferSelect): ServiceOccurrence {
  return {
    id: row.id,
    tenantId: row.tenantId,
    locationId: row.locationId,
    startsAt: isoInstant(row.startsAt),
    serviceType: row.serviceType,
    ruleId: row.ruleId,
    exceptionId: row.exceptionId,
    status: row.status as ServiceOccurrence["status"],
    movedToId: row.movedToId,
  };
}

const optionalUuid = (id: string | null | undefined, entity: string): string | null =>
  id === null || id === undefined ? null : requireUuid(id, entity);

/** The identity of a rule inside one period and location: what a grid row is about. */
const ruleKey = (r: {
  weekday: number;
  nthWeek: number | null;
  time: string;
  serviceType: string;
}) => `${r.weekday}|${r.nthWeek ?? ""}|${hhmm(r.time)}|${r.serviceType}`;

export function dbSchedule(base: DbAdapterBase): ScheduleRepo {
  const dateRange = (range: DateRange) => ({
    from: parseInput(IsoDateSchema, range.from),
    to: parseInput(IsoDateSchema, range.to),
  });

  /** Fails with NOT_FOUND unless the row is the tenant's (an explicit check, not only the FK). */
  const requireOwn = async (
    tx: Tx,
    table: typeof schedulePeriods | typeof locations,
    tenantId: string,
    id: string,
    entity: string,
  ) => {
    const uuid = requireUuid(id, entity);
    const rows = await tx
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.tenantId, tenantId), eq(table.id, uuid)))
      .limit(1);
    expectRow(rows, entity, id);
    return uuid;
  };

  const parseRule = (input: unknown) => parseInput(ServiceRuleInputSchema, input);
  const ruleValues = (data: ReturnType<typeof parseRule>) => ({
    periodId: requireUuid(data.periodId, PERIOD),
    locationId: requireUuid(data.locationId, LOCATION),
    weekday: data.weekday,
    nthWeek: data.nthWeek,
    time: data.time,
    durationMin: data.durationMin,
    serviceType: data.serviceType,
    language: data.language,
    title: data.title,
    note: data.note,
    livestream: data.livestream,
  });

  return {
    getScheduleData(ctx) {
      return base.read(ctx, { periods: [], rules: [], exceptions: [] }, async (tx, tenantId) => {
        const [periods, rules, exceptions] = await Promise.all([
          tx
            .select()
            .from(schedulePeriods)
            .where(eq(schedulePeriods.tenantId, tenantId))
            .orderBy(
              desc(schedulePeriods.priority),
              asc(schedulePeriods.name),
              asc(schedulePeriods.id),
            ),
          tx
            .select()
            .from(serviceRules)
            .where(eq(serviceRules.tenantId, tenantId))
            .orderBy(asc(serviceRules.weekday), asc(serviceRules.time), asc(serviceRules.id)),
          tx
            .select()
            .from(serviceExceptions)
            .where(eq(serviceExceptions.tenantId, tenantId))
            .orderBy(asc(serviceExceptions.date), asc(serviceExceptions.id)),
        ]);
        return {
          periods: periods.map(toPeriod),
          rules: rules.map(toRule),
          exceptions: exceptions.map(toException),
        };
      });
    },
    async listExceptions(ctx, query) {
      const { from, to } = dateRange(query);
      return base.read(ctx, [] as ServiceException[], async (tx, tenantId) =>
        (
          await tx
            .select()
            .from(serviceExceptions)
            .where(
              and(
                eq(serviceExceptions.tenantId, tenantId),
                gte(serviceExceptions.date, from),
                lte(serviceExceptions.date, to),
              ),
            )
            .orderBy(asc(serviceExceptions.date), asc(serviceExceptions.id))
        ).map(toException),
      );
    },

    upsertPeriod(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(SchedulePeriodInputSchema, input);
        if (id === undefined) {
          const rows = await tx
            .insert(schedulePeriods)
            .values({ ...data, tenantId })
            .returning();
          return toPeriod(expectRow(rows, PERIOD, "new"));
        }
        const rows = await tx
          .update(schedulePeriods)
          .set(data)
          .where(
            and(
              eq(schedulePeriods.tenantId, tenantId),
              eq(schedulePeriods.id, requireUuid(id, PERIOD)),
            ),
          )
          .returning();
        return toPeriod(expectRow(rows, PERIOD, id));
      });
    },
    deletePeriod(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        // The rules (and their exceptions) go with the period: foreign keys cascade.
        const rows = await tx
          .delete(schedulePeriods)
          .where(
            and(
              eq(schedulePeriods.tenantId, tenantId),
              eq(schedulePeriods.id, requireUuid(id, PERIOD)),
            ),
          )
          .returning({ id: schedulePeriods.id });
        expectRow(rows, PERIOD, id);
      });
    },

    upsertRule(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseRule(input);
        const values = ruleValues(data);
        if (data.id === undefined) {
          const rows = await tx
            .insert(serviceRules)
            .values({ ...values, tenantId })
            .returning();
          return toRule(expectRow(rows, RULE, "new"));
        }
        const rows = await tx
          .update(serviceRules)
          .set(values)
          .where(
            and(
              eq(serviceRules.tenantId, tenantId),
              eq(serviceRules.id, requireUuid(data.id, RULE)),
            ),
          )
          .returning();
        return toRule(expectRow(rows, RULE, data.id));
      });
    },
    deleteRule(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        // Its exceptions go with it (cascade); materialized occurrences stay, detached.
        const rows = await tx
          .delete(serviceRules)
          .where(
            and(eq(serviceRules.tenantId, tenantId), eq(serviceRules.id, requireUuid(id, RULE))),
          )
          .returning({ id: serviceRules.id });
        expectRow(rows, RULE, id);
      });
    },
    replaceRules(ctx, periodId, locationId, rules) {
      return base.write(ctx, async (tx, tenantId) => {
        // Validate everything before writing anything (one transaction, all or nothing).
        const parsed = rules.map((rule) =>
          parseRule({ ...rule, periodId, locationId, id: undefined }),
        );
        const period = await requireOwn(tx, schedulePeriods, tenantId, periodId, PERIOD);
        const location = await requireOwn(tx, locations, tenantId, locationId, LOCATION);
        const scope = and(
          eq(serviceRules.tenantId, tenantId),
          eq(serviceRules.periodId, period),
          eq(serviceRules.locationId, location),
        );
        const existing = await tx
          .select()
          .from(serviceRules)
          .where(scope)
          .orderBy(asc(serviceRules.id));

        // A grid row that stays the same (weekday, nth week, time, service type) keeps its rule —
        // and with it the exceptions and occurrences that refer to it; the rest is replaced.
        const reusable = new Map<string, (typeof existing)[number][]>();
        for (const row of existing) {
          const key = ruleKey(row);
          reusable.set(key, [...(reusable.get(key) ?? []), row]);
        }
        const result: ServiceRule[] = [];
        for (const rule of parsed) {
          const values = { ...ruleValues(rule), periodId: period, locationId: location };
          const match = reusable.get(ruleKey(rule))?.shift();
          if (match === undefined) {
            const rows = await tx
              .insert(serviceRules)
              .values({ ...values, tenantId })
              .returning();
            result.push(toRule(expectRow(rows, RULE, "new")));
          } else {
            const rows = await tx
              .update(serviceRules)
              .set(values)
              .where(and(eq(serviceRules.tenantId, tenantId), eq(serviceRules.id, match.id)))
              .returning();
            result.push(toRule(expectRow(rows, RULE, match.id)));
          }
        }
        for (const row of [...reusable.values()].flat()) {
          await tx
            .delete(serviceRules)
            .where(and(eq(serviceRules.tenantId, tenantId), eq(serviceRules.id, row.id)));
        }
        return result;
      });
    },

    upsertException(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(ServiceExceptionInputSchema, input);
        const values = {
          ...data,
          locationId: optionalUuid(data.locationId, LOCATION),
          ruleId: optionalUuid(data.ruleId, RULE),
        };
        if (id === undefined) {
          const rows = await tx
            .insert(serviceExceptions)
            .values({ ...values, tenantId })
            .returning();
          return toException(expectRow(rows, EXCEPTION, "new"));
        }
        const rows = await tx
          .update(serviceExceptions)
          .set(values)
          .where(
            and(
              eq(serviceExceptions.tenantId, tenantId),
              eq(serviceExceptions.id, requireUuid(id, EXCEPTION)),
            ),
          )
          .returning();
        return toException(expectRow(rows, EXCEPTION, id));
      });
    },
    deleteException(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const rows = await tx
          .delete(serviceExceptions)
          .where(
            and(
              eq(serviceExceptions.tenantId, tenantId),
              eq(serviceExceptions.id, requireUuid(id, EXCEPTION)),
            ),
          )
          .returning({ id: serviceExceptions.id });
        expectRow(rows, EXCEPTION, id);
      });
    },

    ensureOccurrence(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(EnsureOccurrenceInputSchema, input);
        const key = {
          locationId: requireUuid(data.locationId, LOCATION),
          startsAt: new Date(data.startsAt).toISOString(),
          serviceType: data.serviceType,
        };
        const inserted = await tx
          .insert(serviceOccurrences)
          .values({
            ...key,
            tenantId,
            ruleId: optionalUuid(data.ruleId, RULE),
            exceptionId: optionalUuid(data.exceptionId, EXCEPTION),
          })
          .onConflictDoNothing({
            target: [
              serviceOccurrences.tenantId,
              serviceOccurrences.locationId,
              serviceOccurrences.startsAt,
              serviceOccurrences.serviceType,
            ],
          })
          .returning();
        if (inserted[0] !== undefined) return toOccurrence(inserted[0]);
        // Already materialized (idempotent): return the existing row.
        const rows = await tx
          .select()
          .from(serviceOccurrences)
          .where(
            and(
              eq(serviceOccurrences.tenantId, tenantId),
              eq(serviceOccurrences.locationId, key.locationId),
              eq(serviceOccurrences.startsAt, key.startsAt),
              eq(serviceOccurrences.serviceType, key.serviceType),
            ),
          )
          .limit(1);
        return toOccurrence(expectRow(rows, OCCURRENCE, "new"));
      });
    },
    async listOccurrences(ctx, query) {
      const from = new Date(parseInput(IsoDateTimeSchema, query.from)).toISOString();
      const to = new Date(parseInput(IsoDateTimeSchema, query.to)).toISOString();
      const none: ServiceOccurrence[] = [];
      if (isAnonymous(ctx)) return base.read(ctx, none, async () => none);
      const locationId = query.locationId === undefined ? undefined : asUuid(query.locationId);
      return base.read(ctx, none, async (tx, tenantId) => {
        if (locationId === null) return none; // not a uuid: names no location
        const rows = await tx
          .select()
          .from(serviceOccurrences)
          .where(
            and(
              eq(serviceOccurrences.tenantId, tenantId),
              locationId === undefined ? undefined : eq(serviceOccurrences.locationId, locationId),
              gte(serviceOccurrences.startsAt, from),
              lte(serviceOccurrences.startsAt, to),
            ),
          )
          .orderBy(asc(serviceOccurrences.startsAt), asc(serviceOccurrences.id));
        return rows.map(toOccurrence);
      });
    },
    updateOccurrence(ctx, id, patch) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, OCCURRENCE);
        const data = parseInput(
          ServiceOccurrenceSchema.pick({ status: true, movedToId: true }).partial({
            movedToId: true,
          }),
          patch,
        );
        const rows = await tx
          .update(serviceOccurrences)
          .set({
            status: data.status,
            ...(data.movedToId === undefined
              ? {}
              : { movedToId: optionalUuid(data.movedToId, OCCURRENCE) }),
          })
          .where(and(eq(serviceOccurrences.tenantId, tenantId), eq(serviceOccurrences.id, uuid)))
          .returning();
        return toOccurrence(expectRow(rows, OCCURRENCE, id));
      });
    },
  };
}
