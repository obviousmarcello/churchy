import { expect, it } from "vitest";
import {
  defineContractSuite,
  doc,
  expectContractError,
  expectHiddenFromTenantB,
  ids,
  uniq,
} from "../harness";

const EVERYONE = { everyone: true, roles: [], teamIds: [] };

export const boardContract = defineContractSuite("board", (t) => {
  const input = (title = uniq("hir"), extra: Record<string, unknown> = {}) => ({
    title,
    body: doc("Szombaton takarítás lesz a templomban."),
    audience: EVERYONE,
    ...extra,
  });

  it("creates a draft, publishes it once and archives it", async () => {
    const draft = await t.repo.upsert(t.ctx.a, input());
    expect(draft).toMatchObject({
      tenantId: t.env.tenantA,
      status: "draft",
      publishedAt: null,
      archivedAt: null,
      authorPersonId: t.env.actorA.personId,
      requiresConfirmation: false,
    });
    expect(ids(await t.repo.list(t.ctx.a, { statuses: ["draft"] }))).toContain(draft.id);

    const edited = await t.repo.upsert(t.ctx.a, { ...input("Új cím"), id: draft.id });
    expect(edited).toMatchObject({ id: draft.id, title: "Új cím", status: "draft" });

    const published = await t.repo.publish(t.ctx.a, draft.id);
    expect(published.status).toBe("published");
    expect(published.publishedAt).not.toBeNull();
    await expectContractError(t.repo.publish(t.ctx.a, draft.id), "CONFLICT");
    expect(ids(await t.repo.list(t.ctx.a, { statuses: ["published"] }))).toContain(draft.id);
    expect(ids(await t.repo.list(t.ctx.a, { statuses: ["draft"] }))).not.toContain(draft.id);

    // A published post stays published when it is edited.
    expect((await t.repo.upsert(t.ctx.a, { ...input("Javított cím"), id: draft.id })).status).toBe(
      "published",
    );

    const archived = await t.repo.archive(t.ctx.a, draft.id);
    expect(archived.status).toBe("archived");
    expect(archived.archivedAt).not.toBeNull();
    await expectContractError(t.repo.archive(t.ctx.a, draft.id), "CONFLICT");
    await expectContractError(
      t.repo.upsert(t.ctx.a, { ...input("Még egyszer"), id: draft.id }),
      "CONFLICT",
    );
  });

  it("refuses to publish a post that reaches nobody", async () => {
    const empty = await t.repo.upsert(
      t.ctx.a,
      input(uniq("hir"), { audience: { everyone: false, roles: [], teamIds: [] } }),
    );
    await expectContractError(t.repo.publish(t.ctx.a, empty.id), "VALIDATION");
    const withRole = await t.repo.upsert(t.ctx.a, {
      ...input(),
      id: empty.id,
      audience: { everyone: false, roles: ["volunteer"], teamIds: [] },
    });
    expect((await t.repo.publish(t.ctx.a, withRole.id)).status).toBe("published");
  });

  it("deletes drafts only", async () => {
    const draft = await t.repo.upsert(t.ctx.a, input());
    await t.repo.delete(t.ctx.a, draft.id);
    expect(await t.repo.get(t.ctx.a, draft.id)).toBeNull();

    const live = await t.repo.upsert(t.ctx.a, input());
    await t.repo.publish(t.ctx.a, live.id);
    await expectContractError(t.repo.delete(t.ctx.a, live.id), "CONFLICT");
    await expectContractError(t.repo.delete(t.ctx.a, "nincs-ilyen"), "NOT_FOUND");
  });

  it("records read receipts once and confirmations on request", async () => {
    const post = await t.repo.upsert(t.ctx.a, input(uniq("hir"), { requiresConfirmation: true }));
    await expectContractError(t.repo.markRead(t.ctx.a, post.id), "CONFLICT");
    await t.repo.publish(t.ctx.a, post.id);

    const read = await t.repo.markRead(t.ctx.a, post.id);
    expect(read).toMatchObject({
      tenantId: t.env.tenantA,
      postId: post.id,
      personId: t.env.actorA.personId,
      confirmedAt: null,
    });
    const again = await t.repo.markRead(t.ctx.a, post.id);
    expect(again.readAt).toBe(read.readAt);

    const confirmed = await t.repo.markRead(t.ctx.a, post.id, { confirm: true });
    expect(confirmed.readAt).toBe(read.readAt);
    expect(confirmed.confirmedAt).not.toBeNull();
    // Opening the post again does not take the confirmation back.
    expect((await t.repo.markRead(t.ctx.a, post.id)).confirmedAt).toBe(confirmed.confirmedAt);

    const receipts = await t.repo.listReceipts(t.ctx.a, { postId: post.id });
    expect(receipts).toHaveLength(1);
    expect(await t.repo.listReceipts(t.ctx.a, { personId: t.env.actorA.personId })).toEqual(
      expect.arrayContaining(receipts),
    );

    // Receipts of archived posts stay for the report.
    await t.repo.archive(t.ctx.a, post.id);
    expect(await t.repo.listReceipts(t.ctx.a, { postId: post.id })).toHaveLength(1);
    expect((await t.repo.markRead(t.ctx.a, post.id)).readAt).toBe(read.readAt);
  });

  it("validates input", async () => {
    await expectContractError(t.repo.upsert(t.ctx.a, input("   ")), "VALIDATION");
    await expectContractError(
      t.repo.upsert(
        t.ctx.a,
        input(uniq("hir"), { audience: { everyone: false, roles: ["pap"], teamIds: [] } }),
      ),
      "VALIDATION",
    );
    await expectContractError(
      t.repo.upsert(t.ctx.a, { ...input(), body: { type: "paragraph", content: [] } as never }),
      "VALIDATION",
    );
  });

  it("only addresses teams of the tenant", async () => {
    const team = await t.need("teams").upsert(t.ctx.a, { name: uniq("Csapat"), kind: "other" });
    const ok = await t.repo.upsert(
      t.ctx.a,
      input(uniq("hir"), { audience: { everyone: false, roles: [], teamIds: [team.id] } }),
    );
    expect(ok.audience.teamIds).toEqual([team.id]);

    const foreign = await t.need("teams").upsert(t.ctx.b, { name: uniq("Csapat"), kind: "other" });
    await expectContractError(
      t.repo.upsert(
        t.ctx.a,
        input(uniq("hir"), { audience: { everyone: false, roles: [], teamIds: [foreign.id] } }),
      ),
      "NOT_FOUND",
    );
  });

  it("scopes posts to the tenant and hides them from visitors", async () => {
    const post = await t.repo.upsert(t.ctx.a, input());
    await t.repo.publish(t.ctx.a, post.id);
    await expectHiddenFromTenantB({
      id: post.id,
      getAsB: () => t.repo.get(t.ctx.b, post.id),
      listAsB: () => t.repo.list(t.ctx.b),
    });
    await expectContractError(t.repo.publish(t.ctx.b, post.id), "NOT_FOUND");
    await expectContractError(t.repo.markRead(t.ctx.b, post.id), "NOT_FOUND");
    await expectContractError(t.repo.archive(t.ctx.b, post.id), "NOT_FOUND");
    expect(await t.repo.listReceipts(t.ctx.b, { postId: post.id })).toEqual([]);

    // Visitors and diocesan users see nothing and cannot write.
    expect(await t.repo.list(t.ctx.anonA)).toEqual([]);
    expect(await t.repo.get(t.ctx.anonA, post.id)).toBeNull();
    expect(await t.repo.list(t.ctx.org)).toEqual([]);
    await expectContractError(t.repo.upsert(t.ctx.anonA, input()), "FORBIDDEN");
    await expectContractError(t.repo.upsert(t.ctx.org, input()), "CONTEXT");
    await expectContractError(t.repo.markRead(t.ctx.anonA, post.id), "FORBIDDEN");
  });
});
