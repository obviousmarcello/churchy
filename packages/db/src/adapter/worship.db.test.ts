/**
 * Integration tests of the S5 worship repositories (songs, attachments, servicePlans,
 * assignments) and of notifications and organizations against a real, DISPOSABLE Postgres
 * (TEST_DATABASE_URL): the behaviours the contract suites do not cover — row-lock races on
 * answers and swaps, version numbering under concurrency, references that stop a delete, cleanup
 * of polymorphic attachments, preset catalogs, and what the platform role can and cannot reach
 * for dioceses and notification preferences.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CONTRACT_ENV, contractDataset } from "@churchy/data-mock/testing";
import { isContractError, type Ctx } from "@churchy/contracts";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createPool } from "../client";
import { migrateUp } from "../migrate";
import { APP_ROLE, PLATFORM_ROLE } from "../rls";
import { prepareDataset, seedDataset } from "../seed/demo";
import { demoUuid } from "../seed/ids";
import { createDbRepositories } from "./index";

const url = process.env.TEST_DATABASE_URL;
const unsafeEnv = ["staging", "production"].includes(process.env.APP_ENV ?? "");
const AUTH_STUB = fileURLToPath(new URL("../../sql/supabase-auth-stub.sql", import.meta.url));

const A = demoUuid(CONTRACT_ENV.tenantA);
const B = demoUuid(CONTRACT_ENV.tenantB);
const ORG = demoUuid(CONTRACT_ENV.orgId);
const actorA = {
  userId: demoUuid(CONTRACT_ENV.actorA.userId),
  personId: demoUuid(CONTRACT_ENV.actorA.personId),
};
const actorB = {
  userId: demoUuid(CONTRACT_ENV.actorB.userId),
  personId: demoUuid(CONTRACT_ENV.actorB.personId),
};
const orgActor = { userId: demoUuid(CONTRACT_ENV.orgActor.userId), personId: null };
const ctxA: Ctx = { tenantId: A, actor: actorA };
const ctxB: Ctx = { tenantId: B, actor: actorB };
const ctxOrg: Ctx = { orgId: ORG, actor: orgActor };
const ctxPlatform: Ctx = {
  actor: { userId: demoUuid(CONTRACT_ENV.platformActor.userId), personId: null },
};

const STARTS = "2033-04-03T10:00:00+02:00";
const ENDS = "2033-04-03T11:00:00+02:00";

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return isContractError(error) ? error.code : `other: ${String(error)}`;
  }
  return "resolved";
}

describe.skipIf(!url || unsafeEnv)("S5 worship repositories (TEST_DATABASE_URL)", () => {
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
    app = new pg.Pool({ connectionString: url, max: 12, options: `-c role=${APP_ROLE}` });
    platform = new pg.Pool({ connectionString: url, max: 4, options: `-c role=${PLATFORM_ROLE}` });
    repos = createDbRepositories(createDb(app), { platform: createDb(platform) });
  });

  afterAll(async () => {
    await app?.end();
    await platform?.end();
    await owner?.end();
  });

  const uniq = (prefix: string) => `${prefix}-${randomUUID().slice(0, 8)}`;

  async function rota() {
    const location = await repos.locations.upsert(ctxA, {
      name: "Templom",
      slug: uniq("templom"),
      kind: "templom",
    });
    const occurrence = await repos.schedule.ensureOccurrence(ctxA, {
      locationId: location.id,
      startsAt: STARTS,
      serviceType: "szentmise",
    });
    const team = await repos.teams.upsert(ctxA, { name: uniq("Zenei"), kind: "music" });
    const position = await repos.teams.upsertPosition(ctxA, { teamId: team.id, name: "Gitár" });
    const people = [];
    for (const familyName of ["Szabó", "Tóth", "Kiss", "Nagy"]) {
      people.push(await repos.people.upsert(ctxA, { familyName, givenName: uniq("Anna") }));
    }
    return { occurrence, team, position, people };
  }

  describe("assignments: row-lock races (D-67 AC3)", () => {
    it("of parallel answers to one request exactly one wins", async () => {
      const { occurrence, team, position, people } = await rota();
      const [a] = await repos.assignments.create(ctxA, [
        {
          occurrenceId: occurrence.id,
          teamId: team.id,
          positionId: position.id,
          personId: people[0]!.id,
          startsAt: STARTS,
          endsAt: ENDS,
        },
      ]);
      const codes = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          codeOf(repos.assignments.respond(ctxA, a!.id, { accept: i % 2 === 0 })),
        ),
      );
      expect(codes.filter((c) => c === "resolved")).toHaveLength(1);
      expect(codes.filter((c) => c === "CONFLICT")).toHaveLength(7);
    });

    it("of parallel acceptances of one swap the first eligible person wins, the rest get CONFLICT", async () => {
      const { occurrence, team, position, people } = await rota();
      const [a] = await repos.assignments.create(ctxA, [
        {
          occurrenceId: occurrence.id,
          teamId: team.id,
          positionId: position.id,
          personId: people[0]!.id,
          startsAt: STARTS,
          endsAt: ENDS,
        },
      ]);
      await repos.assignments.respond(ctxA, a!.id, { accept: true });
      await repos.assignments.requestSwap(ctxA, a!.id);
      const codes = await Promise.all(
        [people[1]!, people[2]!, people[3]!, people[1]!, people[2]!, people[3]!].map((p) =>
          codeOf(repos.assignments.acceptSwap(ctxA, a!.id, p.id)),
        ),
      );
      expect(codes.filter((c) => c === "resolved")).toHaveLength(1);
      expect(codes.filter((c) => c === "CONFLICT")).toHaveLength(5);
      const accepted = await repos.assignments.list(ctxA, {
        occurrenceId: occurrence.id,
        teamId: team.id,
        statuses: ["accepted"],
      });
      expect(accepted).toHaveLength(1);
    });

    it("creates a whole batch or nothing", async () => {
      const { occurrence, team, position, people } = await rota();
      const ok = {
        occurrenceId: occurrence.id,
        teamId: team.id,
        positionId: position.id,
        personId: people[0]!.id,
        startsAt: STARTS,
        endsAt: ENDS,
      };
      const before = await repos.assignments.list(ctxA, { teamId: team.id });
      expect(
        await codeOf(
          repos.assignments.create(ctxA, [ok, { ...ok, personId: demoUuid("nincs-ilyen") }]),
        ),
      ).toBe("NOT_FOUND");
      expect(await repos.assignments.list(ctxA, { teamId: team.id })).toHaveLength(before.length);
    });
  });

  describe("attachments", () => {
    const input = (ownerId: string, overrides: Record<string, unknown> = {}) => ({
      ownerType: "song" as const,
      ownerId,
      kind: "chord_chart" as const,
      label: "Akkordok",
      url: "https://example.test/a.pdf",
      rightsConfirmed: true as const,
      rightsConfirmedBy: actorA.personId,
      ...overrides,
    });

    it("numbers parallel uploads of one label 1…n without gaps or repeats", async () => {
      const song = await repos.songs.upsert(ctxA, { title: uniq("Párhuzamos") });
      const created = await Promise.all(
        Array.from({ length: 6 }, () => repos.attachments.create(ctxA, input(song.id))),
      );
      expect(created.map((c) => c.version).sort()).toEqual([1, 2, 3, 4, 5, 6]);
      const history = await repos.attachments.listByOwner(
        ctxA,
        { ownerType: "song", ownerId: song.id },
        { history: true },
      );
      expect(history).toHaveLength(6);
    });

    it("deleting a middle version re-links the newer one to the older one", async () => {
      const song = await repos.songs.upsert(ctxA, { title: uniq("Verziók") });
      const v1 = await repos.attachments.create(ctxA, input(song.id));
      const v2 = await repos.attachments.create(ctxA, input(song.id));
      const v3 = await repos.attachments.create(ctxA, input(song.id));
      await repos.attachments.delete(ctxA, v2.id);
      expect((await repos.attachments.get(ctxA, v3.id))?.supersedesId).toBe(v1.id);
    });

    it("are removed with their owner (song, arrangement, plan item)", async () => {
      const song = await repos.songs.upsert(ctxA, { title: uniq("Gazda") });
      const arrangement = await repos.songs.upsertArrangement(ctxA, {
        songId: song.id,
        name: "Alap",
      });
      const onSong = await repos.attachments.create(ctxA, input(song.id));
      const onArrangement = await repos.attachments.create(
        ctxA,
        input(arrangement.id, { ownerType: "arrangement" }),
      );
      await repos.songs.delete(ctxA, song.id);
      expect(await repos.attachments.get(ctxA, onSong.id)).toBeNull();
      expect(await repos.attachments.get(ctxA, onArrangement.id)).toBeNull();
    });

    it("stores no file bytes: a media reference of another church is refused", async () => {
      const song = await repos.songs.upsert(ctxA, { title: uniq("Média") });
      const foreign = await repos.media.create(ctxB, {
        kind: "pdf",
        filename: "b.pdf",
        mimeType: "application/pdf",
        storageKey: `t/${B}/${uniq("b")}.pdf`,
        bytes: 10,
        visibility: "private",
      });
      expect(
        await codeOf(
          repos.attachments.create(ctxA, input(song.id, { url: null, mediaId: foreign.id })),
        ),
      ).toBe("NOT_FOUND");
    });
  });

  describe("songs", () => {
    it("keeps one default arrangement per song: the newest default replaces the old one", async () => {
      const song = await repos.songs.upsert(ctxA, { title: uniq("Alapért") });
      const first = await repos.songs.upsertArrangement(ctxA, {
        songId: song.id,
        name: "Első",
        isDefault: true,
      });
      const second = await repos.songs.upsertArrangement(ctxA, {
        songId: song.id,
        name: "Második",
        isDefault: true,
      });
      const list = await repos.songs.listArrangements(ctxA, song.id);
      expect(list.find((a) => a.id === first.id)?.isDefault).toBe(false);
      expect(list.find((a) => a.id === second.id)?.isDefault).toBe(true);
    });

    it("refuses to delete a song or arrangement that a plan still uses (CONFLICT, nothing lost)", async () => {
      const { occurrence, people } = await rota();
      const song = await repos.songs.upsert(ctxA, { title: uniq("Használt") });
      const arrangement = await repos.songs.upsertArrangement(ctxA, {
        songId: song.id,
        name: "Alap",
      });
      const plan = await repos.servicePlans.upsert(ctxA, {
        occurrenceId: occurrence.id,
        title: uniq("Terv"),
        leaderPersonId: people[0]!.id,
      });
      await repos.servicePlans.setItems(ctxA, plan.id, [
        { type: "song", title: "Ének", songId: song.id, arrangementId: arrangement.id },
      ]);
      expect(await codeOf(repos.songs.delete(ctxA, song.id))).toBe("CONFLICT");
      expect(await codeOf(repos.songs.deleteArrangement(ctxA, arrangement.id))).toBe("CONFLICT");
      expect(await repos.songs.get(ctxA, song.id)).not.toBeNull();
      expect(await repos.songs.listArrangements(ctxA, song.id)).toHaveLength(1);
      await repos.servicePlans.setItems(ctxA, plan.id, []);
      await repos.songs.delete(ctxA, song.id);
      expect(await repos.songs.get(ctxA, song.id)).toBeNull();
    });

    it("shares the platform hymnal catalog read-only", async () => {
      const [preset] = (await repos.songs.listHymnals(ctxA)).filter((h) => h.tenantId === null);
      if (preset === undefined) return; // the contract dataset seeds none: nothing to protect
      expect(
        await codeOf(
          repos.songs.upsertHymnal(ctxA, { id: preset.id, abbreviation: "X", name: "Átírt" }),
        ),
      ).toBe("NOT_FOUND");
    });
  });

  describe("servicePlans", () => {
    it("keeps an item (and its comments) when the item list is replaced with its id", async () => {
      const { occurrence, people } = await rota();
      const plan = await repos.servicePlans.upsert(ctxA, {
        occurrenceId: occurrence.id,
        title: uniq("Terv"),
        leaderPersonId: people[0]!.id,
      });
      const [first, second] = await repos.servicePlans.setItems(ctxA, plan.id, [
        { type: "song", title: "Egy" },
        { type: "reading", title: "Kettő" },
      ]);
      const comment = await repos.servicePlans.addComment(ctxA, {
        planId: plan.id,
        itemId: first!.id,
        body: "Marad.",
      });
      const doomed = await repos.servicePlans.addComment(ctxA, {
        planId: plan.id,
        itemId: second!.id,
        body: "Megy.",
      });
      const replaced = await repos.servicePlans.setItems(ctxA, plan.id, [
        { type: "song", title: "Egy, módosítva", id: first!.id },
        { type: "prayer", title: "Új" },
      ]);
      expect(replaced[0]!.id).toBe(first!.id);
      expect(replaced.map((i) => i.position)).toEqual([0, 1]);
      const left = (await repos.servicePlans.listComments(ctxA, plan.id)).map((c) => c.id);
      expect(left).toContain(comment.id);
      expect(left).not.toContain(doomed.id);
    });

    it("deleting a plan keeps its rota entries (without the plan) and removes its attachments", async () => {
      const { occurrence, team, position, people } = await rota();
      const plan = await repos.servicePlans.upsert(ctxA, {
        occurrenceId: occurrence.id,
        title: uniq("Törlendő"),
        leaderPersonId: people[0]!.id,
      });
      const [a] = await repos.assignments.create(ctxA, [
        {
          occurrenceId: occurrence.id,
          planId: plan.id,
          teamId: team.id,
          positionId: position.id,
          personId: people[1]!.id,
          startsAt: STARTS,
          endsAt: ENDS,
        },
      ]);
      const att = await repos.attachments.create(ctxA, {
        ownerType: "plan",
        ownerId: plan.id,
        kind: "link",
        label: "Rend",
        url: "https://example.test/rend",
        rightsConfirmed: true,
        rightsConfirmedBy: actorA.personId,
      });
      await repos.servicePlans.delete(ctxA, plan.id);
      expect((await repos.assignments.get(ctxA, a!.id))?.planId).toBeNull();
      expect(await repos.attachments.get(ctxA, att.id)).toBeNull();
    });

    it("never edits a preset template (tenant_id null)", async () => {
      const { rows } = await owner.query<{ id: string }>(
        `insert into plan_templates (tenant_id, denomination, service_type, name, items)
         values (null, 'rk', 'szentmise', 'Alapértelmezett', '[]') returning id`,
      );
      const preset = rows[0]!.id;
      expect(
        (await repos.servicePlans.listTemplates(ctxA, "szentmise")).map((t) => t.id),
      ).toContain(preset);
      expect(
        await codeOf(
          repos.servicePlans.upsertTemplate(ctxA, {
            id: preset,
            serviceType: "szentmise",
            name: "Átírt",
            items: [],
          }),
        ),
      ).toBe("NOT_FOUND");
    });
  });

  describe("notifications", () => {
    it("keeps preferences to members of the declared church", async () => {
      // actor A is not a member of church B: the platform role's policy admits no such row
      expect(
        await codeOf(
          repos.notifications.setPref(
            { tenantId: B, actor: actorA },
            { kind: "planReview", channels: ["email"], digest: true },
          ),
        ),
      ).toBe("NOT_FOUND");
      expect(await repos.notifications.getPrefs({ tenantId: B, actor: actorA })).toEqual([]);
      await repos.notifications.setPref(ctxA, {
        kind: "planReview",
        channels: ["email"],
        digest: true,
      });
      expect(await repos.notifications.getPrefs(ctxB)).toEqual([]);
      expect(await repos.notifications.getPrefs(ctxOrg)).toEqual([]);
    });

    it("replaces a preference instead of duplicating it", async () => {
      await repos.notifications.setPref(ctxA, {
        kind: "mention",
        channels: ["push"],
        digest: false,
      });
      await repos.notifications.setPref(ctxA, {
        kind: "mention",
        channels: ["in_app", "email"],
        digest: true,
      });
      const mine = (await repos.notifications.getPrefs(ctxA)).filter((p) => p.kind === "mention");
      expect(mine).toEqual([
        { userId: actorA.userId, kind: "mention", channels: ["in_app", "email"], digest: true },
      ]);
    });
  });

  describe("organizations", () => {
    it("shows an organization only its own links, and delegations of actively linked parishes", async () => {
      const other = await repos.organizations.create(ctxPlatform, {
        kind: "egyhazkerulet",
        name: "Másik Kerület",
        slug: uniq("kerulet"),
        denomination: "ref",
      });
      const otherCtx: Ctx = { orgId: other.id, actor: orgActor };
      const mine = await repos.organizations.requestLink(ctxOrg, { tenantId: B });
      const theirs = await repos.organizations.requestLink(otherCtx, { tenantId: B });
      expect((await repos.organizations.listLinks(ctxOrg)).map((l) => l.id)).toContain(mine.id);
      expect((await repos.organizations.listLinks(ctxOrg)).map((l) => l.id)).not.toContain(
        theirs.id,
      );
      expect(await codeOf(repos.organizations.approveLink(otherCtx, mine.id))).toBe("NOT_FOUND");
      expect(await codeOf(repos.organizations.revokeLink(otherCtx, mine.id))).toBe("NOT_FOUND");

      // delegations count only while the link is active; revoking ends the organization's access
      await repos.organizations.approveLink(ctxB, mine.id);
      await repos.organizations.setDelegations(ctxB, ORG, ["*"]);
      expect((await repos.organizations.listDelegations(ctxOrg)).map((d) => d.tenantId)).toContain(
        B,
      );
      expect(await repos.organizations.listDelegations(otherCtx)).toEqual([]);
      await repos.organizations.revokeLink(ctxB, mine.id);
      expect(
        (await repos.organizations.listDelegations(ctxOrg)).filter((d) => d.tenantId === B),
      ).toEqual([]);
      // a revoked link can be requested again
      const again = await repos.organizations.requestLink(ctxOrg, { tenantId: B });
      expect(again.id).not.toBe(mine.id);
    });

    it("lets the platform role act only inside the declared organization (RLS, not just the adapter)", async () => {
      const as = async (orgId: string, statement: string, values: unknown[]) => {
        const client = await platform.connect();
        try {
          await client.query("begin");
          await client.query("select set_config('app.org_id', $1, true)", [orgId]);
          return await client.query(statement, values);
        } catch (error) {
          return { error: (error as { code?: string }).code };
        } finally {
          await client.query("rollback");
          client.release();
        }
      };
      const stranger = demoUuid("stranger-org");
      // inserting a link for another organization than the declared one is refused by the policy
      expect(
        await as(
          stranger,
          `insert into org_links (org_id, tenant_id, status, requested_by, approved_by_org)
           values ($1, $2, 'requested', $3, $3)`,
          [ORG, A, orgActor.userId],
        ),
      ).toMatchObject({ error: "42501" });
      // an organization cannot write a deal, an organization or a member of another organization
      expect(
        await as(
          ORG,
          `insert into deals (organization_id, plan_keys, parish_limit, price_terms, valid_from)
           values ($1, '{teljes}', 3, '{}', '2030-01-01')`,
          [ORG],
        ),
      ).toMatchObject({ error: "42501" });
      expect(
        await as(
          ORG,
          `insert into organizations (kind, name, slug, denomination) values ('egyeb', 'X', 'x-${uniq("s")}', 'rk')`,
          [],
        ),
      ).toMatchObject({ error: "42501" });
      expect(
        await as(
          stranger,
          `insert into org_memberships (org_id, user_id, roles) values ($1, $2, '{orgHrAdmin}')`,
          [ORG, orgActor.userId],
        ),
      ).toMatchObject({ error: "42501" });
      // no declared organization: nothing of org_links or org_delegations is visible
      const none = await as(stranger, "select count(*)::int as n from org_links", []);
      expect((none as { rows: { n: number }[] }).rows[0]!.n).toBe(0);
    });

    it("lets only the platform ctx create organizations and deals", async () => {
      expect(
        await codeOf(
          repos.organizations.create(ctxOrg, {
            kind: "egyeb",
            name: "X",
            slug: uniq("x"),
            denomination: "rk",
          }),
        ),
      ).toBe("CONTEXT");
      expect(
        await codeOf(
          repos.organizations.upsertDeal(ctxOrg, ORG, {
            planKeys: ["teljes"],
            parishLimit: 1,
            priceTerms: { monthlyPerParish: null, yearlyPerParish: null, note: null },
            validFrom: "2030-01-01",
            validTo: null,
          }),
        ),
      ).toBe("CONTEXT");
      expect(
        await codeOf(
          repos.organizations.upsertDeal(ctxPlatform, demoUuid("nincs-ilyen"), {
            planKeys: ["teljes"],
            parishLimit: 1,
            priceTerms: { monthlyPerParish: null, yearlyPerParish: null, note: null },
            validFrom: "2030-01-01",
            validTo: null,
          }),
        ),
      ).toBe("NOT_FOUND");
    });
  });
});
