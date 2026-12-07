/**
 * DB adapter of module `people` (`PersonRepo`, SDD §8.2, §21.1, D-51): the single person record of
 * the public staff page and the workspace directory, plus availability blocks.
 *
 * Personal data: the SDD encrypts only special-category content at the application level
 * (pastoral requests, HR, §8.3); `people` fields (names, contact data, the guardian e-mail of a
 * minor) are plain columns protected by RLS, and the public staff projection exposes an e-mail
 * or phone only when its visibility is `public`. Contact-field filtering per viewer is `can()`'s
 * job in the application layer (contract: `list` returns the full row).
 *
 * Deleting a person removes availability blocks and team memberships (FK cascade) and detaches
 * the person from bookings and booking series; a person who still holds assignments, HR tickets
 * or plans is a `CONFLICT`.
 */
import {
  AvailabilityBlockInputSchema,
  IsoDateTimeSchema,
  PersonInputSchema,
  conflict,
  foldForSearch,
  parseInput,
  type AvailabilityBlock,
  type Ctx,
  type Person,
  type PersonQuery,
  type PersonRepo,
  type PublicPerson,
  type StaffGroup,
} from "@churchy/contracts";
import { and, asc, eq, inArray, lte, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client";
import { availabilityBlocks, bookingSeries, bookings, people } from "../schema";
import { asUuid, expectRow, isoInstant, requireUuid, type DbAdapterBase } from "./base";
import { isPgState, staffRead } from "./shared";

type Row = typeof people.$inferSelect;
type BlockRow = typeof availabilityBlocks.$inferSelect;

function toPerson(row: Row): Person {
  return {
    id: row.id,
    tenantId: row.tenantId,
    userId: row.userId,
    prefix: row.prefix,
    familyName: row.familyName,
    givenName: row.givenName,
    suffix: row.suffix,
    roleTitle: row.roleTitle,
    staffGroup: row.staffGroup as StaffGroup, // the pg enum is generated from StaffGroupSchema
    isPublic: row.isPublic,
    bio: row.bio,
    email: row.email,
    phone: row.phone,
    contactVisibility: row.contactVisibility,
    skills: row.skills,
    photoMediaId: row.photoMediaId,
    isMinor: row.isMinor,
    guardianEmail: row.guardianEmail,
    active: row.active,
    sort: row.sort,
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

/** The public staff projection: a contact field only when its visibility is `public`. */
function toPublic(row: Row): PublicPerson {
  return {
    id: row.id,
    prefix: row.prefix,
    familyName: row.familyName,
    givenName: row.givenName,
    suffix: row.suffix,
    roleTitle: row.roleTitle,
    staffGroup: row.staffGroup as StaffGroup,
    bio: row.bio,
    email: row.contactVisibility.email === "public" ? row.email : null,
    phone: row.contactVisibility.phone === "public" ? row.phone : null,
    photoMediaId: row.photoMediaId,
    sort: row.sort,
  };
}

function toBlock(row: BlockRow): AvailabilityBlock {
  return {
    id: row.id,
    tenantId: row.tenantId,
    personId: row.personId,
    from: isoInstant(row.fromAt),
    to: isoInstant(row.toAt),
    rrule: row.rrule,
    note: row.note,
  };
}

/** Escapes `%`, `_` and `\` so user input is matched literally by `LIKE`. */
const likeLiteral = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

export function dbPeople(base: DbAdapterBase): PersonRepo {
  const byName = [asc(people.familyName), asc(people.givenName), asc(people.id)] as const;

  const findOne = async (tx: Tx, where: SQL | undefined) => {
    const row = (await tx.select().from(people).where(where).limit(1))[0];
    return row === undefined ? null : toPerson(row);
  };

  const readOne = (ctx: Ctx, where: (tenantId: string) => SQL | undefined | null) =>
    staffRead(base, ctx, null, async (tx, tenantId) => {
      const predicate = where(tenantId);
      return predicate === null ? null : findOne(tx, predicate);
    });

  return {
    listPublicStaff(ctx) {
      // Public data: anonymous visitors read it, like the mock's `readTenant`.
      return base.read(ctx, [], async (tx, tenantId) => {
        const rows = await tx
          .select()
          .from(people)
          .where(
            and(eq(people.tenantId, tenantId), eq(people.active, true), eq(people.isPublic, true)),
          )
          // staff_group is an enum declared clergy, staff, council, volunteer
          .orderBy(asc(people.staffGroup), asc(people.sort), ...byName);
        return rows.map(toPublic);
      });
    },
    list(ctx, query: PersonQuery = {}) {
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        const where: SQL[] = [eq(people.tenantId, tenantId)];
        const needle = query.query === undefined ? "" : foldForSearch(query.query.trim());
        if (needle !== "") {
          const pattern = `%${likeLiteral(needle)}%`;
          // accent- and case-insensitive on "family given" and "given family" (mirrors the mock)
          where.push(
            sql`(lower(public.hu_unaccent(${people.familyName} || ' ' || ${people.givenName})) like ${pattern}
              or lower(public.hu_unaccent(${people.givenName} || ' ' || ${people.familyName})) like ${pattern})`,
          );
        }
        if (query.skill !== undefined) where.push(sql`${query.skill} = any(${people.skills})`);
        if (query.staffGroup !== undefined) where.push(eq(people.staffGroup, query.staffGroup));
        if (query.active !== undefined) where.push(eq(people.active, query.active));
        if (query.ids !== undefined) {
          const ids = query.ids.map((id) => asUuid(id)).filter((id): id is string => id !== null);
          if (ids.length === 0) return [];
          where.push(inArray(people.id, ids));
        }
        const rows = await tx
          .select()
          .from(people)
          .where(and(...where))
          .orderBy(...byName);
        return rows.map(toPerson);
      });
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return readOne(ctx, (tenantId) =>
        uuid === null ? null : and(eq(people.tenantId, tenantId), eq(people.id, uuid)),
      );
    },
    getByUserId(ctx, userId) {
      const uuid = asUuid(userId);
      return readOne(ctx, (tenantId) =>
        uuid === null ? null : and(eq(people.tenantId, tenantId), eq(people.userId, uuid)),
      );
    },
    upsert(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(PersonInputSchema, input);
        const values = {
          ...data,
          userId: data.userId === null ? null : requireUuid(data.userId, "User"),
          photoMediaId: data.photoMediaId === null ? null : requireUuid(data.photoMediaId, "Media"),
        };
        if (id === undefined) {
          const rows = await tx
            .insert(people)
            .values({ ...values, tenantId })
            .returning();
          return toPerson(expectRow(rows, "Person", "new"));
        }
        const uuid = requireUuid(id, "Person");
        const rows = await tx
          .update(people)
          .set({ ...values, updatedAt: sql`now()` })
          .where(and(eq(people.tenantId, tenantId), eq(people.id, uuid)))
          .returning();
        return toPerson(expectRow(rows, "Person", id));
      });
    },
    delete(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, "Person");
        expectRow(
          await tx
            .select({ id: people.id })
            .from(people)
            .where(and(eq(people.tenantId, tenantId), eq(people.id, uuid))),
          "Person",
          id,
        );
        // Who requested or decided a booking is optional history: detach, do not block.
        await tx
          .update(bookings)
          .set({ requestedByPersonId: null })
          .where(and(eq(bookings.tenantId, tenantId), eq(bookings.requestedByPersonId, uuid)));
        await tx
          .update(bookings)
          .set({ decidedByPersonId: null })
          .where(and(eq(bookings.tenantId, tenantId), eq(bookings.decidedByPersonId, uuid)));
        await tx
          .update(bookingSeries)
          .set({ requestedByPersonId: null })
          .where(
            and(eq(bookingSeries.tenantId, tenantId), eq(bookingSeries.requestedByPersonId, uuid)),
          );
        try {
          await tx.delete(people).where(and(eq(people.tenantId, tenantId), eq(people.id, uuid)));
        } catch (error) {
          if (isPgState(error, "23503")) throw conflict("The person is still referenced");
          throw error;
        }
      });
    },
    reorder(ctx, ids) {
      return base.write(ctx, async (tx, tenantId) => {
        for (const [index, id] of ids.entries()) {
          const uuid = requireUuid(id, "Person");
          const rows = await tx
            .update(people)
            .set({ sort: index, updatedAt: sql`now()` })
            .where(and(eq(people.tenantId, tenantId), eq(people.id, uuid)))
            .returning({ id: people.id });
          expectRow(rows, "Person", id); // rolls the whole reorder back
        }
      });
    },

    async listAvailability(ctx, range) {
      const from = new Date(parseInput(IsoDateTimeSchema, range.from)).toISOString();
      const to = new Date(parseInput(IsoDateTimeSchema, range.to)).toISOString();
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        const where: SQL[] = [
          eq(availabilityBlocks.tenantId, tenantId),
          lte(availabilityBlocks.fromAt, to),
          sql`${availabilityBlocks.toAt} >= ${from}`,
        ];
        if (range.personIds !== undefined) {
          const ids = range.personIds
            .map((id) => asUuid(id))
            .filter((id): id is string => id !== null);
          if (ids.length === 0) return [];
          where.push(inArray(availabilityBlocks.personId, ids));
        }
        const rows = await tx
          .select()
          .from(availabilityBlocks)
          .where(and(...where))
          .orderBy(asc(availabilityBlocks.fromAt), asc(availabilityBlocks.id));
        return rows.map(toBlock);
      });
    },
    addAvailability(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(AvailabilityBlockInputSchema, input);
        const personId = requireUuid(data.personId, "Person");
        expectRow(
          await tx
            .select({ id: people.id })
            .from(people)
            .where(and(eq(people.tenantId, tenantId), eq(people.id, personId))),
          "Person",
          data.personId,
        );
        const rows = await tx
          .insert(availabilityBlocks)
          .values({
            tenantId,
            personId,
            fromAt: new Date(data.from).toISOString(),
            toAt: new Date(data.to).toISOString(),
            rrule: data.rrule,
            note: data.note,
          })
          .returning();
        return toBlock(expectRow(rows, "AvailabilityBlock", "new"));
      });
    },
    removeAvailability(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, "AvailabilityBlock");
        const rows = await tx
          .delete(availabilityBlocks)
          .where(and(eq(availabilityBlocks.tenantId, tenantId), eq(availabilityBlocks.id, uuid)))
          .returning({ id: availabilityBlocks.id });
        expectRow(rows, "AvailabilityBlock", id);
      });
    },
  };
}
