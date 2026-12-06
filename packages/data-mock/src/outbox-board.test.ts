/** Publishing a notice-board post pushes to the people it is addressed to (D-80). */
import type { Repositories } from "@churchy/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { createMockRepositories } from "./repositories";
import type { MockStore } from "./store";
import { CONTRACT_ENV, seedContractFixtures } from "./testing/fixtures";

const env = CONTRACT_ENV;
const ctxA = { tenantId: env.tenantA, actor: env.actorA };
const body = { type: "doc" as const, content: [] };

let store: MockStore;
let repos: Repositories;

beforeEach(() => {
  store = seedContractFixtures();
  repos = createMockRepositories(store);
});

const person = (givenName: string) => repos.people.upsert(ctxA, { familyName: "Teszt", givenName });

describe("outbox: notice board", () => {
  it("publish → one push per addressed person, never to the author, no content", async () => {
    const team = await repos.teams.upsert(ctxA, { name: "Hírnökök", kind: "other" });
    const anna = await person("Anna");
    const bence = await person("Bence");
    for (const p of [anna, bence]) {
      await repos.teams.upsertMember(ctxA, { teamId: team.id, personId: p.id });
    }
    // The author is a member of the team too, but gets no push for their own post.
    await repos.teams.upsertMember(ctxA, { teamId: team.id, personId: env.actorA.personId });
    const post = await repos.board.upsert(ctxA, {
      title: "Titkos terv a pénztárról",
      body,
      audience: { everyone: false, roles: [], teamIds: [team.id] },
      requiresConfirmation: true,
    });
    expect(store.listOutbox()).toEqual([]);
    await repos.board.publish(ctxA, post.id);

    const entries = store.listOutbox();
    expect(entries.map((e) => `${e.channel}:${e.template}`)).toEqual([
      "push:board.published",
      "push:board.published",
    ]);
    const sorted = [anna.id, bence.id].sort();
    expect(entries.map((e) => e.recipient)).toEqual(
      sorted.map((personId) => ({ kind: "person", personId })),
    );
    expect(entries[0]).toMatchObject({
      tenantId: env.tenantA,
      params: { postId: post.id, requiresConfirmation: true, link: `/munkater/hirek/${post.id}` },
    });
    expect(JSON.stringify(entries)).not.toContain("Titkos terv");
  });

  it("a post for a role nobody holds sends nothing", async () => {
    const post = await repos.board.upsert(ctxA, {
      title: "Önkénteseknek",
      body,
      audience: { everyone: false, roles: ["volunteer"], teamIds: [] },
    });
    await repos.board.publish(ctxA, post.id);
    expect(store.listOutbox()).toEqual([]);
  });
});
