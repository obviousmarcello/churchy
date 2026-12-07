/**
 * Behaviour of the S2 website-content repositories (D-90 [BE]) that the shared contract suites do
 * not pin down, against a real DISPOSABLE Postgres (TEST_DATABASE_URL, CI job "Database"):
 * what survives when rules, pages, media or calendars are deleted, the sub-page tree, and the
 * contact form's ciphertext-only storage. Connects as `churchy_app`, so RLS applies.
 */
import { createCipheriv, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isContractError, type Ctx } from "@churchy/contracts";
import { CONTRACT_ENV, contractDataset } from "@churchy/data-mock/testing";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createPool } from "../client";
import { migrateUp } from "../migrate";
import { APP_ROLE } from "../rls";
import { prepareDataset, seedDataset } from "../seed/demo";
import { demoUuid } from "../seed/ids";
import { createDbAdapterBase, type DbAdapterBase, type PayloadEncryptor } from "./base";
import { dbContact } from "./contact";
import { dbEvents } from "./events";
import { dbLocations } from "./locations";
import { dbMedia } from "./media";
import { dbNews } from "./news";
import { dbPages } from "./pages";
import { dbSchedule } from "./schedule";

const url = process.env.TEST_DATABASE_URL;
const unsafeEnv = ["staging", "production"].includes(process.env.APP_ENV ?? "");
const AUTH_STUB = fileURLToPath(new URL("../../sql/supabase-auth-stub.sql", import.meta.url));

const A = demoUuid(CONTRACT_ENV.tenantA);
const actor = { userId: demoUuid(CONTRACT_ENV.actorA.userId), personId: null };
const staff: Ctx = { tenantId: A, actor };
const anonymous: Ctx = { tenantId: A, actor: { userId: null, personId: null } };
const org: Ctx = { orgId: demoUuid(CONTRACT_ENV.orgId), actor };

const key = randomBytes(32);
/** Test-only AES-256-GCM stand-in for D-30. */
const encryptor: PayloadEncryptor = {
  encrypt(_tenantId, plaintext) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]);
  },
};

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return isContractError(error) ? error.code : `other: ${String(error)}`;
  }
  return "resolved";
}

let counter = 0;
const uniq = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(counter += 1)}`;
const doc = (text: string) => ({
  type: "doc" as const,
  content: [{ type: "paragraph" as const, content: [{ type: "text" as const, text }] }],
});

describe.skipIf(!url || unsafeEnv)("S2 website content repositories (TEST_DATABASE_URL)", () => {
  let owner: pg.Pool;
  let app: pg.Pool;
  let base: DbAdapterBase;

  beforeAll(async () => {
    owner = createPool(url);
    const { rows } = await owner.query<{ exists: boolean }>(
      "select to_regclass('auth.users') is not null as exists",
    );
    if (!rows[0]?.exists) await owner.query(readFileSync(AUTH_STUB, "utf8"));
    await migrateUp(owner);
    await seedDataset(createDb(owner), prepareDataset(contractDataset()), { appEnv: "test" });
    app = new pg.Pool({ connectionString: url, max: 3, options: `-c role=${APP_ROLE}` });
    base = createDbAdapterBase(createDb(app));
  });

  afterAll(async () => {
    await app?.end();
    await owner?.end();
  });

  describe("schedule", () => {
    const setup = async () => {
      const schedule = dbSchedule(base);
      const location = await dbLocations(base).upsert(staff, {
        name: "Szent Anna-kápolna",
        slug: uniq("kapolna"),
        kind: "kapolna",
      });
      const period = await schedule.upsertPeriod(staff, { name: uniq("idoszak") });
      return { schedule, location, period };
    };

    it("keeps the rule, its exceptions and occurrences when a grid row stays the same", async () => {
      const { schedule, location, period } = await setup();
      const [sunday, monday] = await schedule.replaceRules(staff, period.id, location.id, [
        { weekday: 7, time: "10:00", serviceType: "szentmise" },
        { weekday: 1, time: "18:00", serviceType: "szentmise" },
      ]);
      const exception = await schedule.upsertException(staff, {
        date: "2031-05-04",
        kind: "modify",
        ruleId: sunday!.id,
        locationId: location.id,
        time: "09:00",
      });
      const occurrence = await schedule.ensureOccurrence(staff, {
        locationId: location.id,
        startsAt: "2031-05-04T10:00:00+02:00",
        serviceType: "szentmise",
        ruleId: sunday!.id,
        exceptionId: exception.id,
      });

      // Sunday stays (new title), Monday is dropped, a Tuesday row is new.
      const replaced = await schedule.replaceRules(staff, period.id, location.id, [
        { weekday: 7, time: "10:00", serviceType: "szentmise", title: "Plébániamise" },
        { weekday: 2, time: "07:00", serviceType: "szentmise" },
      ]);
      expect(replaced[0]).toMatchObject({ id: sunday!.id, title: "Plébániamise" });
      expect(replaced[1]!.id).not.toBe(monday!.id);
      const data = await schedule.getScheduleData(staff);
      expect(data.exceptions.map((e) => e.id)).toContain(exception.id);
      expect(data.rules.filter((r) => r.periodId === period.id)).toHaveLength(2);
      expect(
        (
          await schedule.listOccurrences(staff, {
            from: "2031-05-04T00:00:00+02:00",
            to: "2031-05-04T23:59:59+02:00",
            locationId: location.id,
          })
        )[0],
      ).toMatchObject({ id: occurrence.id, ruleId: sunday!.id });

      // An empty grid removes every rule of the location in that period.
      expect(await schedule.replaceRules(staff, period.id, location.id, [])).toEqual([]);
    });

    it("deleting a rule removes its exceptions and detaches, not deletes, its occurrences", async () => {
      const { schedule, location, period } = await setup();
      const rule = await schedule.upsertRule(staff, {
        periodId: period.id,
        locationId: location.id,
        weekday: 3,
        time: "18:00",
        serviceType: "szentmise",
      });
      const exception = await schedule.upsertException(staff, {
        date: "2031-06-04",
        kind: "cancel",
        ruleId: rule.id,
      });
      const occurrence = await schedule.ensureOccurrence(staff, {
        locationId: location.id,
        startsAt: "2031-06-04T18:00:00+02:00",
        serviceType: "szentmise",
        ruleId: rule.id,
        exceptionId: exception.id,
      });
      await schedule.deleteRule(staff, rule.id);
      expect((await schedule.getScheduleData(staff)).exceptions.map((e) => e.id)).not.toContain(
        exception.id,
      );
      const kept = (
        await schedule.listOccurrences(staff, {
          from: "2031-06-04T00:00:00+02:00",
          to: "2031-06-04T23:59:59+02:00",
        })
      ).find((o) => o.id === occurrence.id);
      expect(kept).toMatchObject({ ruleId: null, exceptionId: null });
    });

    it("moves occurrences, updates periods, rules and exceptions in place", async () => {
      const { schedule, location, period } = await setup();
      const first = await schedule.ensureOccurrence(staff, {
        locationId: location.id,
        startsAt: "2031-07-06T10:00:00+02:00",
        serviceType: "szentmise",
      });
      const target = await schedule.ensureOccurrence(staff, {
        locationId: location.id,
        startsAt: "2031-07-06T11:00:00+02:00",
        serviceType: "szentmise",
      });
      const moved = await schedule.updateOccurrence(staff, first.id, {
        status: "moved",
        movedToId: target.id,
      });
      expect(moved).toMatchObject({ status: "moved", movedToId: target.id });
      // Without `movedToId` the link is kept.
      expect(
        await schedule.updateOccurrence(staff, first.id, { status: "cancelled" }),
      ).toMatchObject({ status: "cancelled", movedToId: target.id });

      const renamed = await schedule.upsertPeriod(staff, { id: period.id, name: "Átnevezve" });
      expect(renamed).toMatchObject({ id: period.id, name: "Átnevezve" });
      const rule = await schedule.upsertRule(staff, {
        periodId: period.id,
        locationId: location.id,
        weekday: 6,
        time: "17:00",
        serviceType: "szentmise",
      });
      expect(
        await schedule.upsertRule(staff, {
          id: rule.id,
          periodId: period.id,
          locationId: location.id,
          weekday: 6,
          time: "17:30",
          serviceType: "szentmise",
        }),
      ).toMatchObject({ id: rule.id, time: "17:30" });
      const exception = await schedule.upsertException(staff, {
        date: "2031-07-12",
        kind: "cancel",
        locationId: location.id,
      });
      expect(
        await schedule.upsertException(staff, {
          id: exception.id,
          date: "2031-07-13",
          kind: "cancel",
          locationId: location.id,
          reason: "Búcsú",
        }),
      ).toMatchObject({ id: exception.id, date: "2031-07-13", reason: "Búcsú" });
      await schedule.deleteException(staff, exception.id);
      expect(await codeOf(schedule.deleteException(staff, exception.id))).toBe("NOT_FOUND");
      expect(
        await schedule.listOccurrences(staff, {
          from: "2031-07-06T00:00:00+02:00",
          to: "2031-07-06T23:59:59+02:00",
          locationId: "nincs-ilyen",
        }),
      ).toEqual([]);
      expect(
        await codeOf(schedule.updateOccurrence(staff, "nincs-ilyen", { status: "moved" })),
      ).toBe("NOT_FOUND");
      expect(await codeOf(schedule.replaceRules(staff, period.id, "nincs-ilyen", []))).toBe(
        "NOT_FOUND",
      );
    });
  });

  describe("news, pages and media", () => {
    it("orders posts newest published first and filters by status", async () => {
      const news = dbNews(base);
      const older = await news.upsert(staff, {
        slug: uniq("hir"),
        title: "Régebbi",
        body: doc("a"),
      });
      const newer = await news.upsert(staff, { slug: uniq("hir"), title: "Újabb", body: doc("b") });
      await news.publish(staff, older.id, "2020-01-01T10:00:00+01:00");
      await news.publish(staff, newer.id, "2020-02-01T10:00:00+01:00");
      const listed = (await news.listPublished(anonymous, { pageSize: 200 })).items.map(
        (p) => p.id,
      );
      expect(listed.indexOf(newer.id)).toBeLessThan(listed.indexOf(older.id));
      const drafts = await news.list(staff, { status: "draft", pageSize: 200 });
      expect(drafts.items.map((p) => p.id)).not.toContain(newer.id);
      expect(await codeOf(news.list(staff, { status: "kész" as never }))).toBe("VALIDATION");
      await news.unpublish(staff, newer.id);
      expect(await news.getBySlug(anonymous, newer.slug)).toBeNull();
      expect(await news.get(org, newer.id)).toBeNull();
    });

    it("refuses page cycles and deleting a page that still has sub-pages", async () => {
      const pages = dbPages(base);
      const parent = await pages.upsert(staff, { slug: uniq("szulo"), title: "Szülő" });
      const child = await pages.upsert(staff, {
        slug: uniq("gyerek"),
        title: "Gyerek",
        parentId: parent.id,
      });
      expect(
        await codeOf(
          pages.upsert(staff, {
            id: parent.id,
            slug: parent.slug,
            title: "Szülő",
            parentId: child.id,
          }),
        ),
      ).toBe("VALIDATION");
      expect(
        await codeOf(
          pages.upsert(staff, {
            id: parent.id,
            slug: parent.slug,
            title: "Szülő",
            parentId: parent.id,
          }),
        ),
      ).toBe("VALIDATION");
      expect(await codeOf(pages.delete(staff, parent.id))).toBe("CONFLICT");
      await pages.delete(staff, child.id);
      await pages.delete(staff, parent.id);
      expect(await pages.get(staff, parent.id)).toBeNull();
    });

    it("keeps media that is still in use and counts storage", async () => {
      const media = dbMedia(base);
      const news = dbNews(base);
      const before = await media.usage(staff);
      const image = await media.create(staff, {
        kind: "image",
        filename: "borito.jpg",
        mimeType: "image/jpeg",
        storageKey: `${uniq("media")}/borito.jpg`,
        bytes: 1000,
        alt: "Borítókép",
      });
      expect((await media.usage(staff)).bytes - before.bytes).toBe(1000);
      const post = await news.upsert(staff, {
        slug: uniq("hir"),
        title: "Képes hír",
        body: doc("c"),
        coverMediaId: image.id,
      });
      expect(await codeOf(media.delete(staff, image.id))).toBe("CONFLICT");
      await news.delete(staff, post.id);
      await media.delete(staff, image.id);
      expect(await media.get(staff, image.id)).toBeNull();
      expect(
        await media.update(
          staff,
          (
            await media.create(staff, {
              kind: "pdf",
              filename: "a.pdf",
              mimeType: "application/pdf",
              storageKey: `${uniq("media")}/a.pdf`,
              bytes: 1,
            })
          ).id,
          {},
        ),
      ).toMatchObject({ kind: "pdf" });
      expect(await media.usage(anonymous)).toEqual({ bytes: 0, count: 0 });
      expect(await media.getMany(staff, [])).toEqual([]);
    });
  });

  describe("events", () => {
    it("deletes overrides with their series and refuses to delete a calendar with events", async () => {
      const events = dbEvents(base);
      const calendar = await events.upsertCalendar(staff, {
        name: uniq("Naptár"),
        color: "#336699",
        kind: "shared",
      });
      const series = await events.upsert(staff, {
        calendarId: calendar.id,
        visibility: "public",
        slug: uniq("sorozat"),
        title: "Hétfői imaóra",
        startsAt: "2031-04-07T18:00:00+02:00",
        rrule: "FREQ=WEEKLY;BYDAY=MO",
      });
      const override = await events.upsert(staff, {
        calendarId: calendar.id,
        visibility: "public",
        slug: uniq("kivetel"),
        title: "Hétfői imaóra (áthelyezve)",
        startsAt: "2031-04-14T19:00:00+02:00",
        parentEventId: series.id,
        recurrenceId: "2031-04-14T18:00:00+02:00",
      });
      expect(override).toMatchObject({ parentEventId: series.id, status: "draft" });
      expect(await codeOf(events.deleteCalendar(staff, calendar.id))).toBe("CONFLICT");
      await events.setStatus(staff, series.id, "cancelled");
      expect((await events.get(staff, series.id))?.status).toBe("cancelled");
      expect(
        (
          await events.list(staff, {
            from: "2031-04-01T00:00:00+02:00",
            to: "2031-04-30T23:59:59+02:00",
            calendarIds: [calendar.id, "nincs-ilyen"],
          })
        ).map((e) => e.id),
      ).toContain(series.id);
      expect(
        await events.list(staff, {
          from: "2031-04-01T00:00:00+02:00",
          to: "2031-04-30T23:59:59+02:00",
          calendarIds: ["nincs-ilyen"],
        }),
      ).toEqual([]);
      await events.delete(staff, series.id);
      expect(await events.get(staff, override.id)).toBeNull();
      await events.deleteCalendar(staff, calendar.id);
      expect(await codeOf(events.deleteCalendar(staff, calendar.id))).toBe("NOT_FOUND");
      const renamed = await events.upsertCalendar(staff, {
        name: "Más",
        color: "#336699",
        kind: "team",
      });
      expect(
        await events.upsertCalendar(staff, {
          id: renamed.id,
          name: "Újra",
          color: "#336699",
          kind: "team",
        }),
      ).toMatchObject({ id: renamed.id, name: "Újra" });
    });
  });

  describe("contact", () => {
    const message = {
      name: "Minta Mária",
      email: "minta.maria@example.test",
      subject: "Érdeklődés",
      message: "Szeretnék érdeklődni a hittanórák időpontjáról. TITKOS-JELZO-42",
      consent: true as const,
    };

    it("numbers messages per church and year and stores only ciphertext", async () => {
      const contact = dbContact(base, encryptor);
      const first = await contact.submit(anonymous, message);
      const second = await contact.submit(anonymous, message);
      const serial = (reference: string) => Number(reference.split("-")[2]);
      expect(first.reference).toMatch(/^KAP-\d{4}-\d{4,}$/);
      expect(serial(second.reference)).toBe(serial(first.reference) + 1);

      const { rows } = await owner.query<{ payload_enc: Buffer }>(
        "select payload_enc from contact_messages where tenant_id = $1 and reference = $2",
        [A, second.reference],
      );
      expect(rows).toHaveLength(1);
      const stored = rows[0]!.payload_enc.toString("latin1");
      for (const plain of ["TITKOS-JELZO-42", "minta.maria@example.test", "Minta"]) {
        expect(stored).not.toContain(plain);
      }
    });

    it("fails closed without an encryptor and for non-church contexts", async () => {
      const before = await owner.query("select count(*)::int as n from contact_messages");
      await expect(dbContact(base).submit(anonymous, message)).rejects.toThrow(/encrypted/);
      expect(await codeOf(dbContact(base, encryptor).submit(org, message))).toBe("CONTEXT");
      const after = await owner.query("select count(*)::int as n from contact_messages");
      expect(after.rows[0]).toEqual(before.rows[0]);
    });
  });
});
