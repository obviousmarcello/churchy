/** Mock repository: the internal notice board, *Belső hírek* (FR-508, D-80). */
import type { BoardPost, BoardReceipt, BoardRepo, Ctx } from "@churchy/contracts";
import {
  BoardPostInputSchema,
  ContractError,
  audienceIsEmpty,
  conflict,
  parseInput,
  resolveBoardRecipients,
  validationError,
} from "@churchy/contracts";
import { own, removeWhere, save, send, staffTenant, writeTenant, type RepoDeps } from "./helpers";

/** The ctx actor's person (authors, readers); FORBIDDEN without one. */
function actorPerson(ctx: Ctx): string {
  if (ctx.actor.personId === null) {
    throw new ContractError("FORBIDDEN", "The actor has no person record in this tenant");
  }
  return ctx.actor.personId;
}

export function mockBoard({ store }: RepoDeps): BoardRepo {
  const d = () => store.data;

  /** People with a login and at least one workspace role, and the team memberships. */
  const recipientSource = (tenantId: string) => {
    const users = new Map(
      d()
        .memberships.filter((m) => m.tenantId === tenantId && m.active && m.wsRoles.length > 0)
        .map((m) => [m.userId, m.wsRoles] as const),
    );
    return {
      members: d().people.flatMap((p) => {
        const roles = p.userId === null ? undefined : users.get(p.userId);
        return p.tenantId === tenantId && p.active && roles
          ? [{ personId: p.id, wsRoles: roles }]
          : [];
      }),
      teamMembers: d()
        .teamMembers.filter((m) => m.tenantId === tenantId)
        .map((m) => ({ teamId: m.teamId, personId: m.personId })),
    };
  };

  const byNewest = (a: BoardPost, b: BoardPost) =>
    Date.parse(b.publishedAt ?? b.updatedAt) - Date.parse(a.publishedAt ?? a.updatedAt);

  return {
    async list(ctx, filter) {
      const tenantId = staffTenant(ctx);
      return d()
        .boardPosts.filter(
          (p) =>
            p.tenantId === tenantId &&
            (filter?.statuses === undefined || filter.statuses.includes(p.status)),
        )
        .sort(byNewest);
    },
    async get(ctx, id) {
      const tenantId = staffTenant(ctx);
      return d().boardPosts.find((p) => p.tenantId === tenantId && p.id === id) ?? null;
    },
    async upsert(ctx, input) {
      const tenantId = writeTenant(ctx);
      const { id, ...data } = parseInput(BoardPostInputSchema, input);
      const existing =
        id === undefined ? undefined : own(d().boardPosts, tenantId, id, "BoardPost");
      if (existing?.status === "archived") throw conflict("An archived post cannot be edited");
      for (const teamId of data.audience.teamIds) own(d().teams, tenantId, teamId, "Team");
      const stamp = store.nowIso();
      const row: BoardPost = {
        ...data,
        id: existing?.id ?? store.nextId("board"),
        tenantId,
        status: existing?.status ?? "draft",
        authorPersonId: existing ? existing.authorPersonId : ctx.actor.personId,
        publishedAt: existing?.publishedAt ?? null,
        archivedAt: null,
        createdAt: existing?.createdAt ?? stamp,
        updatedAt: stamp,
      };
      return save(d().boardPosts, row);
    },
    async publish(ctx, id) {
      const tenantId = writeTenant(ctx);
      const post = own(d().boardPosts, tenantId, id, "BoardPost");
      if (post.status !== "draft") throw conflict("Only a draft can be published");
      if (audienceIsEmpty(post.audience)) {
        throw validationError([
          { path: ["audience"], message: "The post must be addressed to somebody" },
        ]);
      }
      const stamp = store.nowIso();
      const published = save(d().boardPosts, {
        ...post,
        status: "published" as const,
        publishedAt: stamp,
        updatedAt: stamp,
      });
      // Push, no email: the post itself never travels (no content in notifications).
      const recipients = resolveBoardRecipients(post.audience, recipientSource(tenantId)).filter(
        (personId) => personId !== post.authorPersonId,
      );
      send(
        store,
        recipients.map((personId) => ({
          channel: "push" as const,
          template: "board.published" as const,
          recipient: { kind: "person" as const, personId },
          tenantId,
          params: {
            postId: post.id,
            requiresConfirmation: post.requiresConfirmation,
            link: `/munkater/hirek/${post.id}`,
          },
        })),
      );
      return published;
    },
    async archive(ctx, id) {
      const post = own(d().boardPosts, writeTenant(ctx), id, "BoardPost");
      if (post.status !== "published") throw conflict("Only a published post can be archived");
      const stamp = store.nowIso();
      return save(d().boardPosts, {
        ...post,
        status: "archived" as const,
        archivedAt: stamp,
        updatedAt: stamp,
      });
    },
    async delete(ctx, id) {
      const post = own(d().boardPosts, writeTenant(ctx), id, "BoardPost");
      if (post.status !== "draft") {
        throw conflict("Only a draft can be deleted; archive a published post");
      }
      removeWhere(d().boardReceipts, (r) => r.postId === post.id);
      removeWhere(d().boardPosts, (p) => p.id === post.id);
    },
    async markRead(ctx, id, options) {
      const tenantId = writeTenant(ctx);
      const personId = actorPerson(ctx);
      const post = own(d().boardPosts, tenantId, id, "BoardPost");
      if (post.status === "draft") throw conflict("A draft cannot be read yet");
      const stamp = store.nowIso();
      const existing = d().boardReceipts.find(
        (r) => r.postId === post.id && r.personId === personId,
      );
      const receipt: BoardReceipt = {
        tenantId,
        postId: post.id,
        personId,
        readAt: existing?.readAt ?? stamp,
        confirmedAt: existing?.confirmedAt ?? (options?.confirm ? stamp : null),
      };
      if (existing) Object.assign(existing, receipt);
      else d().boardReceipts.push(receipt);
      return receipt;
    },
    async listReceipts(ctx, filter) {
      const tenantId = staffTenant(ctx);
      return d().boardReceipts.filter(
        (r) =>
          r.tenantId === tenantId &&
          (filter.postId === undefined || r.postId === filter.postId) &&
          (filter.personId === undefined || r.personId === filter.personId),
      );
    },
  };
}
