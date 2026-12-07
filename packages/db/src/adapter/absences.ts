/**
 * DB adapter of module `absences` (`AbsenceRepo`, FR-904/905, D-73, SDD §25.1, §25.3, §25.7):
 * absences, staff profiles (work pattern, manager), leave entitlements and the platform
 * working-day calendar.
 *
 * - **Contexts.** A tenant ctx works on its own rows. An organization ctx reads ABSENCES of
 *   actively linked parishes (read-only: migration 0037 `org_linked_read`); staff profiles and
 *   entitlements have no diocesan branch, so an org ctx gets nothing of them. Anonymous visitors
 *   and platform contexts read nothing; every write needs a tenant ctx.
 * - **What is sensitive.** The schema keeps absences, profiles and entitlements as plain columns
 *   (a date range, the type key, working days; no reason text and no health facts: ticket content
 *   lives encrypted in `hr_tickets`). The `type` key can still hint at a leave kind: which
 *   viewer sees it is `can()`'s job, and a calendar shows only *Távol*.
 * - **The working-day calendar** is a platform table (public holidays and swapped working days, no
 *   personal data): it is read through the platform role (`DbDeps.platform`,
 *   `DATABASE_URL_PLATFORM`), like the plan catalogue.
 */
import {
  AbsenceInputSchema,
  AbsenceStatusSchema,
  IsoDateSchema,
  LeaveEntitlementInputSchema,
  LeaveEntitlementSchema,
  StaffProfileInputSchema,
  ctxScope,
  isAnonymous,
  parseInput,
  type Absence,
  type AbsenceRepo,
  type Ctx,
  type LeaveEntitlement,
  type StaffProfile,
  type WorkdayCalendarEntry,
} from "@churchy/contracts";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import type { Tx } from "../client";
import { absences, leaveEntitlements, people, staffProfiles, workdayCalendar } from "../schema";
import { asUuid, expectRow, isoInstant, requireUuid, type DbAdapterBase } from "./base";
import { expectAll, staffRead } from "./shared";

type AbsenceRow = typeof absences.$inferSelect;
type ProfileRow = typeof staffProfiles.$inferSelect;
type EntitlementRow = typeof leaveEntitlements.$inferSelect;

const ABSENCE = "Absence";
const PERSON = "Person";
const YearSchema = LeaveEntitlementSchema.shape.year;

function toAbsence(row: AbsenceRow): Absence {
  return {
    id: row.id,
    tenantId: row.tenantId,
    personId: row.personId,
    startDate: row.startDate,
    endDate: row.endDate,
    halfDayStart: row.halfDayStart,
    halfDayEnd: row.halfDayEnd,
    type: row.type,
    workingDays: Number(row.workingDays),
    ticketId: row.ticketId,
    status: row.status as Absence["status"], // the pg enums are generated from the contract enums
    createdAt: isoInstant(row.createdAt),
  };
}

function toProfile(row: ProfileRow): StaffProfile {
  return {
    tenantId: row.tenantId,
    personId: row.personId,
    position: row.position,
    employmentType: row.employmentType as StaffProfile["employmentType"],
    employer: row.employer as StaffProfile["employer"],
    startDate: row.startDate,
    endDate: row.endDate,
    managerPersonId: row.managerPersonId,
    weeklyHours: row.weeklyHours,
    workPattern: row.workPattern,
  };
}

function toEntitlement(row: EntitlementRow): LeaveEntitlement {
  return {
    tenantId: row.tenantId,
    personId: row.personId,
    year: row.year,
    daysTotal: Number(row.daysTotal),
    carriedOver: Number(row.carriedOver),
    adjustments: row.adjustments,
    note: row.note,
  };
}

/** `NOT_FOUND` unless every person exists in the tenant. */
async function expectPeople(tx: Tx, tenantId: string, ids: readonly string[]): Promise<void> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return;
  const found = await tx
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.tenantId, tenantId), inArray(people.id, unique)));
  expectAll(found.length, unique.length, PERSON);
}

export function dbAbsences(base: DbAdapterBase, platform: DbAdapterBase): AbsenceRepo {
  /**
   * Absences: tenant ctx, or an organization ctx (RLS shows it the rows of actively linked
   * parishes only). Anonymous visitors and platform contexts get `empty` without a query.
   */
  const absenceRead = <T>(
    ctx: Ctx,
    empty: T,
    fn: (tx: Tx, tenantId: string | null) => Promise<T>,
  ): Promise<T> => {
    const scope = ctxScope(ctx);
    if (isAnonymous(ctx) || scope.kind === "platform") return Promise.resolve(empty);
    return base.run(ctx, (tx) => fn(tx, scope.kind === "tenant" ? scope.tenantId : null));
  };
  const inTenant = (tenantId: string | null) =>
    tenantId === null ? undefined : eq(absences.tenantId, tenantId);

  return {
    async list(ctx, query) {
      const from = parseInput(IsoDateSchema, query.from);
      const to = parseInput(IsoDateSchema, query.to);
      const personIds = query.personIds?.map((id) => asUuid(id)).filter((id) => id !== null);
      const statuses = query.statuses?.map((s) => parseInput(AbsenceStatusSchema, s));
      return absenceRead<Absence[]>(ctx, [], async (tx, tenantId) => {
        if (personIds?.length === 0) return []; // none of the ids can name a person
        const rows = await tx
          .select()
          .from(absences)
          .where(
            and(
              inTenant(tenantId),
              lte(absences.startDate, to),
              gte(absences.endDate, from),
              personIds === undefined ? undefined : inArray(absences.personId, personIds),
              statuses === undefined ? undefined : inArray(absences.status, statuses),
            ),
          )
          .orderBy(asc(absences.startDate), asc(absences.id));
        return rows.map(toAbsence);
      });
    },

    async get(ctx, id) {
      const uuid = asUuid(id);
      return absenceRead<Absence | null>(ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const rows = await tx
          .select()
          .from(absences)
          .where(and(inTenant(tenantId), eq(absences.id, uuid)))
          .limit(1);
        return rows[0] === undefined ? null : toAbsence(rows[0]);
      });
    },

    async create(ctx, input) {
      const data = parseInput(AbsenceInputSchema, input);
      return base.write(ctx, async (tx, tenantId) => {
        const personId = requireUuid(data.personId, PERSON);
        const ticketId = data.ticketId === null ? null : requireUuid(data.ticketId, "HrTicket");
        await expectPeople(tx, tenantId, [personId]);
        const rows = await tx
          .insert(absences)
          .values({
            tenantId,
            personId,
            startDate: data.startDate,
            endDate: data.endDate,
            halfDayStart: data.halfDayStart,
            halfDayEnd: data.halfDayEnd,
            type: data.type,
            workingDays: String(data.workingDays),
            ticketId, // the composite foreign key keeps it within the tenant (NOT_FOUND otherwise)
            status: data.status,
          })
          .returning();
        return toAbsence(expectRow(rows, ABSENCE, "new"));
      });
    },

    async setStatus(ctx, id, status) {
      const next = parseInput(AbsenceStatusSchema, status);
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, ABSENCE);
        const rows = await tx
          .update(absences)
          .set({ status: next })
          .where(and(eq(absences.tenantId, tenantId), eq(absences.id, uuid)))
          .returning();
        return toAbsence(expectRow(rows, ABSENCE, id));
      });
    },

    async getStaffProfile(ctx, personId) {
      const uuid = asUuid(personId);
      return staffRead<StaffProfile | null>(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const rows = await tx
          .select()
          .from(staffProfiles)
          .where(and(eq(staffProfiles.tenantId, tenantId), eq(staffProfiles.personId, uuid)))
          .limit(1);
        return rows[0] === undefined ? null : toProfile(rows[0]);
      });
    },

    async listStaffProfiles(ctx) {
      return staffRead<StaffProfile[]>(base, ctx, [], async (tx, tenantId) => {
        const rows = await tx
          .select()
          .from(staffProfiles)
          .where(eq(staffProfiles.tenantId, tenantId))
          .orderBy(asc(staffProfiles.startDate), asc(staffProfiles.personId));
        return rows.map(toProfile);
      });
    },

    async upsertStaffProfile(ctx, input) {
      const data = parseInput(StaffProfileInputSchema, input);
      return base.write(ctx, async (tx, tenantId) => {
        const personId = requireUuid(data.personId, PERSON);
        const manager =
          data.managerPersonId === null ? null : requireUuid(data.managerPersonId, PERSON);
        await expectPeople(tx, tenantId, manager === null ? [personId] : [personId, manager]);
        const values = {
          position: data.position,
          employmentType: data.employmentType,
          employer: data.employer,
          startDate: data.startDate,
          endDate: data.endDate,
          managerPersonId: manager,
          weeklyHours: data.weeklyHours,
          workPattern: data.workPattern,
        };
        const rows = await tx
          .insert(staffProfiles)
          .values({ tenantId, personId, ...values })
          .onConflictDoUpdate({
            target: staffProfiles.personId,
            set: values,
            setWhere: eq(staffProfiles.tenantId, tenantId),
          })
          .returning();
        return toProfile(expectRow(rows, "StaffProfile", data.personId));
      });
    },

    async getEntitlement(ctx, personId, year) {
      const y = parseInput(YearSchema, year);
      const uuid = asUuid(personId);
      return staffRead<LeaveEntitlement | null>(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const rows = await tx
          .select()
          .from(leaveEntitlements)
          .where(
            and(
              eq(leaveEntitlements.tenantId, tenantId),
              eq(leaveEntitlements.personId, uuid),
              eq(leaveEntitlements.year, y),
            ),
          )
          .limit(1);
        return rows[0] === undefined ? null : toEntitlement(rows[0]);
      });
    },

    async upsertEntitlement(ctx, input) {
      const data = parseInput(LeaveEntitlementInputSchema, input);
      return base.write(ctx, async (tx, tenantId) => {
        const personId = requireUuid(data.personId, PERSON);
        await expectPeople(tx, tenantId, [personId]);
        const values = {
          daysTotal: String(data.daysTotal),
          carriedOver: String(data.carriedOver),
          adjustments: data.adjustments,
          note: data.note,
        };
        const rows = await tx
          .insert(leaveEntitlements)
          .values({ tenantId, personId, year: data.year, ...values })
          .onConflictDoUpdate({
            target: [leaveEntitlements.personId, leaveEntitlements.year],
            set: values,
            setWhere: eq(leaveEntitlements.tenantId, tenantId),
          })
          .returning();
        return toEntitlement(expectRow(rows, "LeaveEntitlement", data.personId));
      });
    },

    async listWorkdayCalendar(ctx, year) {
      const y = parseInput(YearSchema, year);
      ctxScope(ctx);
      return platform.run(ctx, async (tx) => {
        const rows = await tx
          .select()
          .from(workdayCalendar)
          .where(
            and(
              gte(workdayCalendar.date, `${String(y).padStart(4, "0")}-01-01`),
              lte(workdayCalendar.date, `${String(y).padStart(4, "0")}-12-31`),
            ),
          )
          .orderBy(asc(workdayCalendar.date));
        return rows.map((r): WorkdayCalendarEntry => ({
          date: r.date,
          kind: r.kind as WorkdayCalendarEntry["kind"],
          name: r.name,
        }));
      });
    },
  };
}
