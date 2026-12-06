/** The demo data of the generic duty rota (D-67 AC4) and the notice board (D-80). */
import { audienceIsEmpty, resolveBoardRecipients } from "@churchy/contracts";
import { describe, expect, it } from "vitest";
import { createDemoDatasetWithPersonas, DEMO_TENANT_IDS } from "./index";

const NOW = new Date("2026-11-13T10:00:00+01:00");
const { dataset: DS, personas: PERSONAS } = createDemoDatasetWithPersonas(NOW);
const CHURCHES = [
  DEMO_TENANT_IDS.catholic,
  DEMO_TENANT_IDS.reformed,
  DEMO_TENANT_IDS.baptist,
] as const;

describe("generic rota demo data (D-67 AC4)", () => {
  it.each(CHURCHES)("%s has a planless rota for at least 3 non-music teams", (tid) => {
    const teams = new Map(DS.teams.filter((t) => t.tenantId === tid).map((t) => [t.id, t]));
    const planless = DS.assignments.filter((a) => a.tenantId === tid && a.planId === null);
    const teamsWithRota = new Set(
      planless.filter((a) => teams.get(a.teamId)?.kind !== "music").map((a) => a.teamId),
    );
    expect(teamsWithRota.size).toBeGreaterThanOrEqual(3);
    expect(planless.every((a) => teams.get(a.teamId)?.kind !== "music")).toBe(true);
  });

  it.each(CHURCHES)("%s: nobody serves twice in one service, nobody away is assigned", (tid) => {
    const rows = DS.assignments.filter((a) => a.tenantId === tid && a.planId === null);
    const keys = rows.map((a) => `${a.occurrenceId}|${a.personId}`);
    expect(new Set(keys).size).toBe(keys.length);
    const away = DS.absences.filter((a) => a.tenantId === tid && a.status === "approved");
    for (const a of rows) {
      const date = a.startsAt.slice(0, 10);
      expect(
        away.some((x) => x.personId === a.personId && x.startDate <= date && x.endDate >= date),
        a.id,
      ).toBe(false);
    }
  });

  it.each(CHURCHES)("%s: planless assignments sit on occurrences of the tenant", (tid) => {
    const occurrences = new Set(
      DS.serviceOccurrences.filter((o) => o.tenantId === tid).map((o) => o.id),
    );
    for (const a of DS.assignments.filter((x) => x.tenantId === tid && x.planId === null)) {
      expect(occurrences.has(a.occurrenceId!), a.id).toBe(true);
    }
  });

  it("every church has an assignment that waits for the volunteer persona or a swap to take over", () => {
    for (const tid of CHURCHES) {
      const states = new Set(
        DS.assignments.filter((a) => a.tenantId === tid && a.planId === null).map((a) => a.status),
      );
      expect(states.has("accepted")).toBe(true);
      expect(states.has("requested") || states.has("swap_requested")).toBe(true);
    }
  });
});

describe("notice board demo data (D-80)", () => {
  it.each(CHURCHES)("%s has published, draft and archived posts", (tid) => {
    const posts = DS.boardPosts.filter((p) => p.tenantId === tid);
    expect(new Set(posts.map((p) => p.status))).toEqual(
      new Set(["draft", "published", "archived"]),
    );
    expect(posts.some((p) => p.requiresConfirmation)).toBe(true);
    for (const p of posts) {
      expect(audienceIsEmpty(p.audience), p.id).toBe(false);
      expect(p.publishedAt === null, p.id).toBe(p.status === "draft");
    }
  });

  it.each(CHURCHES)("%s: receipts belong to recipients of published posts only", (tid) => {
    const roles = new Map(
      DS.memberships.filter((m) => m.tenantId === tid).map((m) => [m.userId, m.wsRoles] as const),
    );
    const source = {
      members: DS.people.flatMap((p) => {
        const wsRoles = p.userId === null ? undefined : roles.get(p.userId);
        return p.tenantId === tid && wsRoles && wsRoles.length > 0
          ? [{ personId: p.id, wsRoles }]
          : [];
      }),
      teamMembers: DS.teamMembers.filter((m) => m.tenantId === tid),
    };
    for (const post of DS.boardPosts.filter((p) => p.tenantId === tid)) {
      const receipts = DS.boardReceipts.filter((r) => r.postId === post.id);
      if (post.status === "draft") {
        expect(receipts, post.id).toEqual([]);
        continue;
      }
      const recipients = new Set(resolveBoardRecipients(post.audience, source));
      expect(receipts.length, post.id).toBeGreaterThan(0);
      expect(receipts.length, post.id).toBeLessThan(recipients.size);
      for (const r of receipts)
        expect(recipients.has(r.personId), `${post.id} ${r.personId}`).toBe(true);
      if (!post.requiresConfirmation) {
        expect(receipts.every((r) => r.confirmedAt === null)).toBe(true);
      }
    }
  });

  it("the volunteer persona has read nothing, so the board shows unread posts", () => {
    for (const tid of CHURCHES) {
      const userId = PERSONAS.tenants[tid]?.["onkentes"];
      const volunteer = DS.people.find((p) => p.tenantId === tid && p.userId === userId);
      expect(volunteer, tid).toBeDefined();
      const posts = DS.boardPosts.filter((p) => p.tenantId === tid);
      expect(posts.some((p) => p.status === "published" && p.audience.everyone)).toBe(true);
      expect(DS.boardReceipts.some((r) => r.personId === volunteer!.id)).toBe(false);
    }
  });
});
