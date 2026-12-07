/**
 * Integration tests of the S4 workspace repositories (people, teams, rooms, bookings, members)
 * against a real, DISPOSABLE Postgres (TEST_DATABASE_URL): the booking concurrency guarantee
 * (NFR-15, no double booking whatever the interleaving), the last-owner invariant under
 * concurrency, and the behaviours the contract suites do not cover (deleting rooms/people/teams
 * with references, the cross-church membership list, the unknown-address invitation guard).
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CONTRACT_ENV, contractDataset } from "@churchy/data-mock/testing";
import { bookingsOverlap, isContractError, type Ctx, type Booking } from "@churchy/contracts";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createPool } from "../client";
import { migrateUp } from "../migrate";
import { APP_ROLE, PLATFORM_ROLE } from "../rls";
import { prepareDataset, seedDataset } from "../seed/demo";
import { demoUuid } from "../seed/ids";
import { createDbRepositories, type UserProvisioner } from "./index";

const url = process.env.TEST_DATABASE_URL;
const unsafeEnv = ["staging", "production"].includes(process.env.APP_ENV ?? "");
const AUTH_STUB = fileURLToPath(new URL("../../sql/supabase-auth-stub.sql", import.meta.url));

const A = demoUuid(CONTRACT_ENV.tenantA);
const B = demoUuid(CONTRACT_ENV.tenantB);
const actorA = {
  userId: demoUuid(CONTRACT_ENV.actorA.userId),
  personId: demoUuid(CONTRACT_ENV.actorA.personId),
};
const actorB = {
  userId: demoUuid(CONTRACT_ENV.actorB.userId),
  personId: demoUuid(CONTRACT_ENV.actorB.personId),
};
const ctxA: Ctx = { tenantId: A, actor: actorA };
const ctxB: Ctx = { tenantId: B, actor: actorB };
const platformCtx: Ctx = {
  actor: { userId: demoUuid(CONTRACT_ENV.platformActor.userId), personId: null },
};

const day = (n: number) => `2033-03-${String(n).padStart(2, "0")}`;
const at = (d: number, hhmm: string) => `${day(d)}T${hhmm}:00+01:00`;

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return isContractError(error) ? error.code : `other: ${String(error)}`;
  }
  return "resolved";
}

/** No two blocking bookings of one room may overlap (buffers included). */
function expectNoOverlap(rows: readonly Booking[]) {
  const live = rows.filter((b) => b.status === "pending" || b.status === "approved");
  for (const [i, a] of live.entries()) {
    for (const b of live.slice(i + 1)) {
      if (a.roomId === b.roomId) {
        expect(bookingsOverlap(a, b), `${a.id} overlaps ${b.id}`).toBe(false);
      }
    }
  }
}

describe.skipIf(!url || unsafeEnv)("S4 workspace repositories (TEST_DATABASE_URL)", () => {
  let owner: pg.Pool;
  let app: pg.Pool;
  let platform: pg.Pool;
  let repos: ReturnType<typeof createDbRepositories>;

  beforeAll(async () => {
    owner = createPool(url);
    const { rows } = await owner.query<{ exists: boolean }>(
      "select to_regclass('auth.users') is not null as exists",
    );
    if (!rows[0]?.exists) await owner.query(readFileSync(AUTH_STUB, "utf8"));
    await migrateUp(owner);
    await seedDataset(createDb(owner), prepareDataset(contractDataset()), { appEnv: "test" });
    // a pool large enough for real parallelism
    app = new pg.Pool({ connectionString: url, max: 12, options: `-c role=${APP_ROLE}` });
    platform = new pg.Pool({ connectionString: url, max: 4, options: `-c role=${PLATFORM_ROLE}` });
    const provisionUser: UserProvisioner = async ({ email, name }) => {
      const id = randomUUID();
      await owner.query(
        "insert into auth.users (id, email, aud, role) values ($1, $2, 'authenticated', 'authenticated')",
        [id, email],
      );
      await owner.query("update profiles set name = $2 where id = $1", [id, name]);
      return { userId: id };
    };
    repos = createDbRepositories(createDb(app), { platform: createDb(platform), provisionUser });
  });

  afterAll(async () => {
    await app?.end();
    await platform?.end();
    await owner?.end();
  });

  async function newRoom(ctx: Ctx = ctxA) {
    const location = await repos.locations.upsert(ctx, {
      name: "Plébániaház",
      slug: `haz-${randomUUID().slice(0, 8)}`,
      kind: "egyeb",
    });
    return repos.rooms.upsert(ctx, { locationId: location.id, name: "Közösségi terem" });
  }

  describe("booking concurrency (NFR-15)", () => {
    it("the exclusion constraint itself rejects an overlap inserted behind the adapter's back", async () => {
      const room = await newRoom();
      const insert = (starts: string, ends: string, status = "approved") =>
        owner.query(
          `insert into bookings (tenant_id, room_id, starts_at, ends_at, status, title)
           values ($1, $2, $3, $4, $5, 'Közvetlen')`,
          [A, room.id, starts, ends, status],
        );
      await insert(at(1, "10:00"), at(1, "11:00"));
      await expect(insert(at(1, "10:30"), at(1, "11:30"))).rejects.toMatchObject({ code: "23P01" });
      await insert(at(1, "10:30"), at(1, "11:30"), "cancelled"); // cancelled rows never block
      await insert(at(1, "11:00"), at(1, "12:00")); // half-open: back to back is fine
    });

    it("of many parallel requests for one slot exactly one wins, the rest get CONFLICT with its id", async () => {
      const room = await newRoom();
      const attempts = Array.from({ length: 24 }, (_, i) =>
        repos.bookings
          .create(ctxA, {
            roomId: room.id,
            startsAt: at(2, "10:00"),
            endsAt: at(2, "11:00"),
            title: `Kérés ${i}`,
          })
          .then(
            (booking) => ({ booking }),
            (error: unknown) => ({ error }),
          ),
      );
      const results = await Promise.all(attempts);
      const won = results.filter((r): r is { booking: Booking } => "booking" in r);
      const lost = results.filter((r): r is { error: unknown } => "error" in r);
      expect(won).toHaveLength(1);
      expect(lost).toHaveLength(23);
      for (const { error } of lost) {
        expect(isContractError(error, "CONFLICT")).toBe(true);
        expect(
          (error as { details: { conflictingBookingId: string } }).details.conflictingBookingId,
        ).toBe(won[0]!.booking.id);
      }
    });

    it("parallel overlapping slots (with buffers) never leave two overlapping bookings", async () => {
      const room = await newRoom();
      const starts = Array.from({ length: 16 }, (_, i) => i * 20); // minutes after 08:00, 60 min long
      const results = await Promise.all(
        starts.map((m) => {
          const h = String(8 + Math.floor(m / 60)).padStart(2, "0");
          const min = String(m % 60).padStart(2, "0");
          const e = m + 60;
          const eh = String(8 + Math.floor(e / 60)).padStart(2, "0");
          const emin = String(e % 60).padStart(2, "0");
          return codeOf(
            repos.bookings.create(ctxA, {
              roomId: room.id,
              startsAt: at(3, `${h}:${min}`),
              endsAt: at(3, `${eh}:${emin}`),
              bufferBeforeMin: 5,
              bufferAfterMin: 10,
              title: `Sáv ${m}`,
            }),
          );
        }),
      );
      expect(results.filter((r) => r === "resolved").length).toBeGreaterThanOrEqual(1);
      expect(results.filter((r) => r !== "resolved" && r !== "CONFLICT")).toEqual([]);
      const rows = await repos.bookings.list(ctxA, {
        from: at(3, "00:00"),
        to: at(3, "23:59"),
        roomIds: [room.id],
      });
      expect(rows.length).toBe(results.filter((r) => r === "resolved").length);
      expectNoOverlap(rows);
    });

    it("two bookings moved into the same free slot at once: one moves, the other gets CONFLICT", async () => {
      const room = await newRoom();
      const one = await repos.bookings.create(ctxA, {
        roomId: room.id,
        startsAt: at(4, "08:00"),
        endsAt: at(4, "09:00"),
        title: "Egy",
      });
      const two = await repos.bookings.create(ctxA, {
        roomId: room.id,
        startsAt: at(4, "09:00"),
        endsAt: at(4, "10:00"),
        title: "Kettő",
      });
      const moved = await Promise.all([
        codeOf(
          repos.bookings.update(ctxA, one.id, { startsAt: at(4, "14:00"), endsAt: at(4, "15:00") }),
        ),
        codeOf(
          repos.bookings.update(ctxA, two.id, { startsAt: at(4, "14:30"), endsAt: at(4, "15:30") }),
        ),
      ]);
      expect([...moved].sort()).toEqual(["CONFLICT", "resolved"]);
      expectNoOverlap(
        await repos.bookings.list(ctxA, {
          from: at(4, "00:00"),
          to: at(4, "23:59"),
          roomIds: [room.id],
        }),
      );
    });

    it("parallel series over the same dates book each date once", async () => {
      const room = await newRoom();
      const occurrences = [5, 12, 19, 26].map((d) => ({
        startsAt: at(d, "18:00"),
        endsAt: at(d, "19:00"),
      }));
      const series = (title: string) => ({
        roomId: room.id,
        rrule: "FREQ=WEEKLY;COUNT=4",
        dtstart: occurrences[0]!.startsAt,
        durationMin: 60,
        title,
      });
      const results = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          repos.bookings.createSeries(ctxA, series(`Sorozat ${i}`), occurrences, {
            skipConflicts: true,
          }),
        ),
      );
      expect(results.reduce((n, r) => n + r.created.length, 0)).toBe(4);
      expect(results.reduce((n, r) => n + r.conflicts.length, 0)).toBe(16);
      const rows = await repos.bookings.list(ctxA, {
        from: at(1, "00:00"),
        to: at(30, "23:59"),
        roomIds: [room.id],
      });
      expect(rows).toHaveLength(4);
      expectNoOverlap(rows);
    });

    it("a conflicting series without skipConflicts writes nothing, not even the series", async () => {
      const room = await newRoom();
      await repos.bookings.create(ctxA, {
        roomId: room.id,
        startsAt: at(9, "18:30"),
        endsAt: at(9, "19:30"),
        title: "Foglalt",
      });
      const before = await owner.query(
        "select count(*)::int as n from booking_series where room_id = $1",
        [room.id],
      );
      const occurrences = [8, 9, 10].map((d) => ({
        startsAt: at(d, "18:00"),
        endsAt: at(d, "19:00"),
      }));
      const code = await codeOf(
        repos.bookings.createSeries(
          ctxA,
          {
            roomId: room.id,
            rrule: "FREQ=DAILY;COUNT=3",
            dtstart: occurrences[0]!.startsAt,
            durationMin: 60,
            title: "Sor",
          },
          occurrences,
          { skipConflicts: false },
        ),
      );
      expect(code).toBe("CONFLICT");
      const after = await owner.query(
        "select count(*)::int as n from booking_series where room_id = $1",
        [room.id],
      );
      expect(after.rows[0].n).toBe(before.rows[0].n);
      expect(
        await repos.bookings.list(ctxA, {
          from: at(8, "00:00"),
          to: at(10, "23:59"),
          roomIds: [room.id],
        }),
      ).toHaveLength(1);
    });

    it("an approved or pending request can only be decided once", async () => {
      const room = await newRoom();
      const booking = await repos.bookings.create(ctxA, {
        roomId: room.id,
        startsAt: at(11, "10:00"),
        endsAt: at(11, "11:00"),
        title: "Döntés",
      });
      const decisions = await Promise.all([
        codeOf(repos.bookings.decide(ctxA, booking.id, "approved")),
        codeOf(repos.bookings.decide(ctxA, booking.id, "rejected")),
      ]);
      expect([...decisions].sort()).toEqual(["CONFLICT", "resolved"]);
    });

    it("a booking of another tenant's room is NOT_FOUND, never a conflict that reveals it", async () => {
      const room = await newRoom(ctxA);
      await repos.bookings.create(ctxA, {
        roomId: room.id,
        startsAt: at(12, "10:00"),
        endsAt: at(12, "11:00"),
        title: "A",
      });
      expect(
        await codeOf(
          repos.bookings.create(ctxB, {
            roomId: room.id,
            startsAt: at(12, "10:00"),
            endsAt: at(12, "11:00"),
            title: "B",
          }),
        ),
      ).toBe("NOT_FOUND");
    });
  });

  describe("rooms, people, teams: references", () => {
    it("a room with future bookings cannot be deleted; without them it goes with its mappings", async () => {
      const room = await newRoom();
      const spare = await newRoom();
      const future = new Date(Date.now() + 7 * 24 * 3600_000);
      const booking = await repos.bookings.create(ctxA, {
        roomId: room.id,
        startsAt: future.toISOString(),
        endsAt: new Date(future.getTime() + 3600_000).toISOString(),
        title: "Jövő",
      });
      expect(await codeOf(repos.rooms.delete(ctxA, room.id))).toBe("CONFLICT");
      await repos.bookings.cancel(ctxA, booking.id);
      const location = room.locationId;
      const both = await repos.rooms.upsertServiceBlock(ctxA, {
        locationId: location,
        serviceType: "szentmise",
        roomIds: [room.id, spare.id],
      });
      const only = await repos.rooms.upsertServiceBlock(ctxA, {
        locationId: location,
        serviceType: "gyonas",
        roomIds: [room.id],
      });
      await repos.rooms.delete(ctxA, room.id);
      expect(await repos.rooms.get(ctxA, room.id)).toBeNull();
      expect(await repos.bookings.get(ctxA, booking.id)).toBeNull();
      const blocks = await repos.rooms.listServiceBlocks(ctxA);
      expect(blocks.find((b) => b.id === both.id)?.roomIds).toEqual([spare.id]);
      expect(blocks.find((b) => b.id === only.id)).toBeUndefined();
    });

    it("deleting a person or a team detaches their bookings; members and positions go with them", async () => {
      const room = await newRoom();
      const person = await repos.people.upsert(ctxA, {
        familyName: "Törlendő",
        givenName: "Tamás",
      });
      const team = await repos.teams.upsert(ctxA, { name: "Törlendő csapat", kind: "other" });
      const position = await repos.teams.upsertPosition(ctxA, { teamId: team.id, name: "Tag" });
      await repos.teams.upsertMember(ctxA, {
        teamId: team.id,
        personId: person.id,
        positionIds: [position.id],
      });
      const booking = await repos.bookings.create(ctxA, {
        roomId: room.id,
        startsAt: at(15, "10:00"),
        endsAt: at(15, "11:00"),
        title: "Hivatkozó",
        requestedByPersonId: person.id,
        teamId: team.id,
      });
      await repos.people.delete(ctxA, person.id);
      await repos.teams.delete(ctxA, team.id);
      const after = await repos.bookings.get(ctxA, booking.id);
      expect(after).toMatchObject({ requestedByPersonId: null, teamId: null });
      expect(await repos.teams.listMembers(ctxA, { teamId: team.id })).toEqual([]);
      expect(await repos.teams.listPositions(ctxA, team.id)).toEqual([]);
    });

    it("people search is accent-insensitive in both name orders and treats LIKE wildcards literally", async () => {
      const p = await repos.people.upsert(ctxA, { familyName: "Őrségi", givenName: "Ágnes" });
      const found = async (query: string) =>
        (await repos.people.list(ctxA, { query })).map((x) => x.id);
      expect(await found("orsegi")).toContain(p.id);
      expect(await found("agnes orsegi")).toContain(p.id);
      expect(await found("%")).not.toContain(p.id);
      expect(await found("_rseg")).not.toContain(p.id);
    });

    it("lists people and teams by Hungarian collation (cs after c)", async () => {
      const names = ["Csóka", "Cz", "Dobos", "Cerny"].map((familyName) => ({
        familyName,
        givenName: "Teszt",
        skills: ["rendezes-teszt"],
      }));
      for (const n of names) await repos.people.upsert(ctxA, n);
      const sorted = (await repos.people.list(ctxA, { skill: "rendezes-teszt" })).map(
        (p) => p.familyName,
      );
      expect(sorted).toEqual(["Cerny", "Cz", "Csóka", "Dobos"]);
    });
  });

  describe("edge cases of the directory, teams and bookings", () => {
    const range = { from: at(20, "00:00"), to: at(20, "23:59") };

    it("people: filters, lookups by user, reorder, ids that cannot exist", async () => {
      const a = await repos.people.upsert(ctxA, {
        familyName: "Sorrend",
        givenName: "Egy",
        staffGroup: "staff",
        active: false,
      });
      const b = await repos.people.upsert(ctxA, {
        familyName: "Sorrend",
        givenName: "Kettő",
        staffGroup: "staff",
      });
      expect(
        (await repos.people.list(ctxA, { ids: [a.id, b.id], active: false })).map((p) => p.id),
      ).toEqual([a.id]);
      expect(
        (await repos.people.list(ctxA, { ids: [a.id, b.id], staffGroup: "staff" })).map(
          (p) => p.id,
        ),
      ).toEqual([a.id, b.id]);
      expect(await repos.people.list(ctxA, { ids: ["nem-uuid"] })).toEqual([]);
      expect(await repos.people.get(ctxA, "nem-uuid")).toBeNull();
      expect(await repos.people.getByUserId(ctxA, "nem-uuid")).toBeNull();
      expect((await repos.people.getByUserId(ctxA, actorA.userId))?.id).toBe(actorA.personId);
      expect(await repos.people.getByUserId(ctxB, actorA.userId)).toBeNull();
      await repos.people.reorder(ctxA, [b.id, a.id]);
      expect((await repos.people.get(ctxA, b.id))?.sort).toBe(0);
      expect((await repos.people.get(ctxA, a.id))?.sort).toBe(1);
      expect(await codeOf(repos.people.reorder(ctxA, [b.id, "nem-uuid"]))).toBe("NOT_FOUND");
      expect(await codeOf(repos.people.reorder(ctxB, [a.id]))).toBe("NOT_FOUND");
      expect(
        await codeOf(
          repos.people.upsert(ctxA, {
            familyName: "Nincs",
            givenName: "Login",
            userId: randomUUID(),
          }),
        ),
      ).toBe("NOT_FOUND");
      expect(
        await repos.people.listAvailability(ctxA, { ...range, personIds: ["nem-uuid"] }),
      ).toEqual([]);
      expect(await codeOf(repos.people.removeAvailability(ctxA, randomUUID()))).toBe("NOT_FOUND");
      expect(await codeOf(repos.people.delete(ctxA, "nem-uuid"))).toBe("NOT_FOUND");
    });

    it("teams: ids that cannot exist, positions of other teams, removing what is not there", async () => {
      const team = await repos.teams.upsert(ctxA, { name: "Szélső esetek", kind: "tech" });
      const person = await repos.people.upsert(ctxA, { familyName: "Tag", givenName: "Tibor" });
      expect(await repos.teams.get(ctxA, "nem-uuid")).toBeNull();
      expect(await repos.teams.listPositions(ctxA, "nem-uuid")).toEqual([]);
      expect(await repos.teams.listMembers(ctxA, { teamId: "nem-uuid" })).toEqual([]);
      expect(await repos.teams.listMembers(ctxA, { personId: "nem-uuid" })).toEqual([]);
      const bad = await repos.teams
        .upsertMember(ctxA, { teamId: team.id, personId: person.id, positionIds: ["nem-uuid"] })
        .catch((e: unknown) => e);
      expect(isContractError(bad, "VALIDATION")).toBe(true);
      expect(
        await codeOf(repos.teams.upsertMember(ctxA, { teamId: team.id, personId: "nem-uuid" })),
      ).toBe("NOT_FOUND");
      const position = await repos.teams.upsertPosition(ctxA, {
        teamId: team.id,
        name: "Első",
        sort: 1,
      });
      const renamed = await repos.teams.upsertPosition(ctxA, {
        id: position.id,
        teamId: team.id,
        name: "Átnevezve",
      });
      expect(renamed).toMatchObject({ id: position.id, name: "Átnevezve" });
      const member = await repos.teams.upsertMember(ctxA, {
        teamId: team.id,
        personId: person.id,
        positionIds: [position.id, position.id],
      });
      expect(member.positionIds).toEqual([position.id]);
      const again = await repos.teams.upsertMember(ctxA, {
        teamId: team.id,
        personId: person.id,
        notes: "új",
      });
      expect(again).toMatchObject({ notes: "új", positionIds: [] });
      expect(await codeOf(repos.teams.removeMember(ctxA, team.id, "nem-uuid"))).toBe("NOT_FOUND");
      expect(await codeOf(repos.teams.removeMember(ctxA, team.id, randomUUID()))).toBe("NOT_FOUND");
      expect(await codeOf(repos.teams.deletePosition(ctxA, randomUUID()))).toBe("NOT_FOUND");
      expect(await codeOf(repos.teams.delete(ctxA, "nem-uuid"))).toBe("NOT_FOUND");
      expect(
        await codeOf(repos.teams.upsert(ctxA, { id: randomUUID(), name: "X", kind: "other" })),
      ).toBe("NOT_FOUND");
    });

    it("bookings: unknown ids, empty filters, decisions, the update of a cancelled booking", async () => {
      const room = await newRoom();
      expect(await repos.bookings.get(ctxA, "nem-uuid")).toBeNull();
      expect(await repos.bookings.list(ctxA, { ...range, roomIds: ["nem-uuid"] })).toEqual([]);
      expect(await repos.bookings.list(ctxA, { ...range, statuses: [] })).toEqual([]);
      expect(await codeOf(repos.bookings.update(ctxA, randomUUID(), { title: "X" }))).toBe(
        "NOT_FOUND",
      );
      expect(await codeOf(repos.bookings.cancel(ctxA, "nem-uuid"))).toBe("NOT_FOUND");
      const booking = await repos.bookings.create(ctxA, {
        roomId: room.id,
        startsAt: at(20, "10:00"),
        endsAt: at(20, "11:00"),
        title: "Egy",
      });
      expect(await codeOf(repos.bookings.decide(ctxA, booking.id, "cancelled" as never))).toBe(
        "VALIDATION",
      );
      const rejected = await repos.bookings.decide(ctxA, booking.id, "rejected");
      expect(rejected).toMatchObject({ status: "rejected", decidedByPersonId: actorA.personId });
      expect(await codeOf(repos.bookings.decide(ctxA, booking.id, "approved"))).toBe("CONFLICT");
      // a rejected booking does not block: another can take the slot, and editing the rejected one is free
      await repos.bookings.create(ctxA, {
        roomId: room.id,
        startsAt: at(20, "10:00"),
        endsAt: at(20, "11:00"),
        title: "Két",
      });
      const edited = await repos.bookings.update(ctxA, booking.id, { title: "Átírt" });
      expect(edited).toMatchObject({ title: "Átírt", status: "rejected" });
      expect(
        await codeOf(
          repos.bookings.create(ctxA, {
            roomId: "nem-uuid",
            startsAt: at(20, "12:00"),
            endsAt: at(20, "13:00"),
            title: "X",
          }),
        ),
      ).toBe("NOT_FOUND");
      expect(await codeOf(repos.bookings.expireHolds(ctxA, "nem-datum"))).toBe("VALIDATION");
      expect(await repos.bookings.listServiceConflicts(ctxA)).toEqual(expect.any(Array));
      expect(await repos.bookings.listServiceConflicts(ctxB)).toEqual(expect.any(Array));
    });

    it("rooms: lookups, list filters, mappings of other tenants and wrong ids", async () => {
      const room = await newRoom();
      expect(await repos.rooms.get(ctxA, "nem-uuid")).toBeNull();
      expect(await repos.rooms.list(ctxA, { locationId: "nem-uuid" })).toEqual([]);
      expect(
        await codeOf(
          repos.rooms.upsert(ctxA, {
            locationId: room.locationId,
            name: "X",
            managerPersonIds: [randomUUID()],
          }),
        ),
      ).toBe("NOT_FOUND");
      expect(
        await codeOf(
          repos.rooms.upsert(ctxA, { id: randomUUID(), locationId: room.locationId, name: "X" }),
        ),
      ).toBe("NOT_FOUND");
      expect(await codeOf(repos.rooms.delete(ctxA, "nem-uuid"))).toBe("NOT_FOUND");
      const block = await repos.rooms.upsertServiceBlock(ctxA, {
        locationId: room.locationId,
        serviceType: "ige",
        roomIds: [room.id],
      });
      const moved = await repos.rooms.upsertServiceBlock(ctxA, {
        id: block.id,
        locationId: room.locationId,
        serviceType: "ige",
        roomIds: [room.id],
        bufferBeforeMin: 5,
      });
      expect(moved).toMatchObject({ id: block.id, bufferBeforeMin: 5 });
      expect(await codeOf(repos.rooms.deleteServiceBlock(ctxA, randomUUID()))).toBe("NOT_FOUND");
      expect(await codeOf(repos.rooms.deleteServiceBlock(ctxB, block.id))).toBe("NOT_FOUND");
    });
  });

  describe("members", () => {
    async function churchWithOwners() {
      const tenant = await repos.tenants.create(platformCtx, {
        slug: `tulaj-${randomUUID().slice(0, 8)}`,
        name: "Párhuzamos Teszt Gyülekezet",
        denomination: "bapt",
      });
      const ctx: Ctx = { tenantId: tenant.id, actor: platformCtx.actor };
      const mail = () => `${randomUUID().slice(0, 8)}@example.test`;
      const first = await repos.members.invite(ctx, {
        email: mail(),
        name: "Első Tulaj",
        role: "owner",
      });
      const second = await repos.members.invite(ctx, {
        email: mail(),
        name: "Második Tulaj",
        role: "owner",
      });
      return { ctx, first, second };
    }

    it("two owners demoted at the same time: one succeeds, the church keeps an owner", async () => {
      for (let round = 0; round < 3; round += 1) {
        const { ctx, first, second } = await churchWithOwners();
        const codes = await Promise.all([
          codeOf(repos.members.update(ctx, first.userId, { role: "admin" })),
          codeOf(repos.members.update(ctx, second.userId, { active: false })),
        ]);
        expect([...codes].sort()).toEqual(["CONFLICT", "resolved"]);
        const owners = (await repos.members.list(ctx)).filter(
          (m) => m.role === "owner" && m.active,
        );
        expect(owners).toHaveLength(1);
      }
    });

    it("lists a user's active memberships across churches, only their own", async () => {
      const profile = await owner.query<{ email: string }>(
        "select email from profiles where id = $1",
        [actorA.userId],
      );
      const member = await repos.members.invite(ctxB, {
        email: profile.rows[0]!.email.toUpperCase(),
        name: "Más név",
        role: "editor",
      });
      expect(member.userId).toBe(actorA.userId); // the existing profile is reused, whatever the case
      const own = await repos.members.listOwnMemberships(ctxA);
      expect(own.map((m) => m.tenantId).sort()).toEqual([A, B].sort());
      expect(own.every((m) => m.userId === actorA.userId && m.createdAt.endsWith("Z"))).toBe(true);
      await repos.members.update(ctxB, actorA.userId, { active: false });
      expect((await repos.members.listOwnMemberships(ctxA)).map((m) => m.tenantId)).toEqual([A]);
    });

    it("inviting an unknown address without a user provisioner is a configuration error, nothing is written", async () => {
      const bare = createDbRepositories(createDb(app), { platform: createDb(platform) });
      const email = `senki-${randomUUID().slice(0, 8)}@example.test`;
      await expect(
        bare.members.invite(ctxA, { email, name: "Senki", role: "editor" }),
      ).rejects.toThrow(/provisioner/);
      expect(
        (await owner.query("select 1 from profiles where lower(email) = $1", [email])).rowCount,
      ).toBe(0);
      // an address that already has a profile still works
      const profile = await owner.query<{ email: string }>(
        "select email from profiles where id = $1",
        [actorB.userId],
      );
      await expect(
        bare.members.invite(ctxA, {
          email: profile.rows[0]!.email,
          name: "Meglévő",
          role: "editor",
        }),
      ).resolves.toMatchObject({
        userId: actorB.userId,
      });
    });

    it("members of other tenants and non-uuid ids are simply not found", async () => {
      expect(await repos.members.get(ctxA, "nem-uuid")).toBeNull();
      expect(await codeOf(repos.members.update(ctxA, "nem-uuid", { active: true }))).toBe(
        "NOT_FOUND",
      );
      const onlyB = await repos.members.invite(ctxB, {
        email: `csak-b-${randomUUID().slice(0, 8)}@example.test`,
        name: "Csak B",
        role: "editor",
      });
      expect(await repos.members.get(ctxA, onlyB.userId)).toBeNull();
      expect((await repos.members.list(ctxA)).map((m) => m.userId)).not.toContain(onlyB.userId);
      expect(await codeOf(repos.members.update(ctxA, onlyB.userId, { active: false }))).toBe(
        "NOT_FOUND",
      );
    });
  });
});
