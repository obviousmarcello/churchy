import { beforeEach, describe, expect, it, vi } from "vitest";
import { systemCtx, type Ctx, type OutboxEntry, type Repositories } from "@churchy/contracts";
// eslint-disable-next-line no-restricted-imports -- seed-data fixtures + mock adapter, not application code
import {
  createDemoDatasetWithPersonas,
  createMockRepositories,
  createMockStore,
  DEMO_TENANT_IDS,
  type MockStore,
} from "@churchy/data-mock";
import { notifyMentions, notifyPlanApproved, notifyPlanReview } from "./plan-notify";

vi.mock("server-only", () => ({}));

const NOW = new Date("2026-11-13T10:00:00+01:00");
const tenantId = DEMO_TENANT_IDS.catholic;
const { dataset, personas } = createDemoDatasetWithPersonas(NOW);

let store: MockStore;
let repos: Repositories;
let ctx: Ctx;
let leaderId: string;
let kantorId: string;

const templates = (entries: OutboxEntry[]) => entries.map((e) => `${e.channel}:${e.template}`);

beforeEach(async () => {
  store = createMockStore(dataset, { now: () => NOW });
  repos = createMockRepositories(store);
  const people = await repos.people.list(systemCtx(tenantId));
  const personOf = (persona: string) =>
    people.find((p) => p.userId === personas.tenants[tenantId]?.[persona])?.id as string;
  leaderId = personOf("vezeto");
  kantorId = personOf("zenei");
  ctx = {
    tenantId,
    actor: { userId: personas.tenants[tenantId]?.["iroda"] as string, personId: personOf("iroda") },
  };
});

describe("plan notifications (via notify(), not the repositories)", () => {
  it("review requested, approved and mentions reach the right people, without content", async () => {
    const loc = await repos.locations.upsert(ctx, {
      name: "Templom",
      slug: "templom-t",
      kind: "templom",
    });
    const occ = await repos.schedule.ensureOccurrence(ctx, {
      locationId: loc.id,
      startsAt: "2032-06-06T10:00:00+02:00",
      serviceType: "szentmise",
    });
    const plan = await repos.servicePlans.upsert(ctx, {
      occurrenceId: occ.id,
      title: "Vasárnapi szentmise",
      leaderPersonId: leaderId,
    });
    store.clearOutbox();
    const job = { ctx, repos, now: NOW };

    // The repository sends nothing itself.
    const reviewed = await repos.servicePlans.setStatus(ctx, plan.id, "in_review");
    expect(store.listOutbox()).toEqual([]);

    await notifyPlanReview(job, reviewed, [{ kind: "person", personId: kantorId }]);
    const review = store.listOutbox();
    expect(templates(review)).toContain("email:plan.reviewRequested");
    for (const entry of review) {
      expect(entry.template).toBe("plan.reviewRequested");
      expect(entry.recipient).toEqual({ kind: "person", personId: kantorId });
      expect(entry.params).toMatchObject({ planId: plan.id });
    }
    expect(JSON.stringify(review)).not.toContain("Vasárnapi szentmise");
    store.clearOutbox();

    const approved = await repos.servicePlans.setStatus(ctx, plan.id, "approved");
    await notifyPlanApproved(job, approved);
    const approvedEntries = store.listOutbox();
    expect(approvedEntries.length).toBeGreaterThan(0);
    for (const entry of approvedEntries) {
      expect(entry.template).toBe("plan.approved");
      expect(entry.recipient).toEqual({ kind: "person", personId: leaderId });
    }
    store.clearOutbox();

    // The approver who is also the leader is not told about their own approval.
    await notifyPlanApproved(
      { ...job, ctx: { ...ctx, actor: { ...ctx.actor, personId: leaderId } } },
      approved,
    );
    expect(store.listOutbox()).toEqual([]);

    // Mentions: duplicates fold, the author is skipped, the text never leaves the workspace.
    await repos.servicePlans.addComment(ctx, {
      planId: plan.id,
      body: "Kérlek, nézd meg.",
      mentions: [kantorId, kantorId],
    });
    expect(store.listOutbox()).toEqual([]);
    await notifyMentions(job, approved, [kantorId, kantorId, ctx.actor.personId as string]);
    const mentions = store.listOutbox();
    expect(mentions.length).toBeGreaterThan(0);
    for (const entry of mentions) {
      expect(entry.template).toBe("plan.mention");
      expect(entry.recipient).toEqual({ kind: "person", personId: kantorId });
    }
    expect(JSON.stringify(mentions)).not.toContain("nézd meg");
  });
});
