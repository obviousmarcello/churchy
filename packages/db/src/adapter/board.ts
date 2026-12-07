/**
 * DB adapter of module `board` (`BoardRepo`, SDD §20 *Internal notice board*, D-80): posts of the
 * internal notice board and their read receipts. Internal only: anonymous, organization and
 * platform contexts read nothing.
 *
 * Lifecycle: `draft` → `published` → `archived`; only drafts are deleted (their receipts, if any,
 * cascade). The audience is stored in real columns (`audience_everyone`, `audience_roles`,
 * `audience_team_ids`); who may *read* a post is the server's `can("board.view", post)`. The
 * database session knows the tenant, not the actor, so an audience-aware RLS predicate is not
 * built yet (see `packages/db/README.md`): today a post is isolated per tenant only.
 *
 * Not here (later slice): the push *Új belső hír* on publish. The mock puts `board.published` in
 * its outbox; the DB adapter has no outbox yet, so publishing only changes the post. The pure
 * `resolveBoardRecipients` stays the single recipient resolver for the push and the read report.
 */
import {
  BoardPostInputSchema,
  ContractError,
  audienceIsEmpty,
  conflict,
  parseInput,
  validationError,
  type BoardPost,
  type BoardPostStatus,
  type BoardReceipt,
  type BoardRepo,
} from "@churchy/contracts";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client";
import { boardPosts, boardReceipts, teams } from "../schema";
import { asUuid, expectRow, isoInstant, requireUuid, type DbAdapterBase } from "./base";
import { expectAll, requireUuids, staffRead } from "./shared";

type PostRow = typeof boardPosts.$inferSelect;
type ReceiptRow = typeof boardReceipts.$inferSelect;

function toPost(row: PostRow): BoardPost {
  return {
    id: row.id,
    tenantId: row.tenantId,
    title: row.title,
    body: row.body,
    audience: {
      everyone: row.audienceEveryone,
      roles: row.audienceRoles as BoardPost["audience"]["roles"], // pg enum generated from the contract
      teamIds: row.audienceTeamIds,
    },
    requiresConfirmation: row.requiresConfirmation,
    status: row.status as BoardPostStatus, // pg enum generated from the contract
    authorPersonId: row.authorPersonId,
    publishedAt: row.publishedAt === null ? null : isoInstant(row.publishedAt),
    archivedAt: row.archivedAt === null ? null : isoInstant(row.archivedAt),
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

function toReceipt(row: ReceiptRow): BoardReceipt {
  return {
    tenantId: row.tenantId,
    postId: row.postId,
    personId: row.personId,
    readAt: isoInstant(row.readAt),
    confirmedAt: row.confirmedAt === null ? null : isoInstant(row.confirmedAt),
  };
}

export function dbBoard(base: DbAdapterBase): BoardRepo {
  /** The post, locked for the rest of the transaction; `NOT_FOUND` unless it belongs to the tenant. */
  const lockPost = async (tx: Tx, tenantId: string, id: string): Promise<PostRow> =>
    expectRow(
      await tx
        .select()
        .from(boardPosts)
        .where(
          and(eq(boardPosts.tenantId, tenantId), eq(boardPosts.id, requireUuid(id, "BoardPost"))),
        )
        .for("update"),
      "BoardPost",
      id,
    );

  return {
    list(ctx, filter) {
      return staffRead(base, ctx, [], async (tx, tenantId) =>
        (
          await tx
            .select()
            .from(boardPosts)
            .where(
              and(
                eq(boardPosts.tenantId, tenantId),
                filter?.statuses === undefined
                  ? undefined
                  : filter.statuses.length === 0
                    ? sql`false`
                    : inArray(boardPosts.status, filter.statuses),
              ),
            )
            .orderBy(
              desc(sql`coalesce(${boardPosts.publishedAt}, ${boardPosts.updatedAt})`),
              desc(boardPosts.id),
            )
        ).map(toPost),
      );
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return staffRead(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const row = (
          await tx
            .select()
            .from(boardPosts)
            .where(and(eq(boardPosts.tenantId, tenantId), eq(boardPosts.id, uuid)))
        )[0];
        return row === undefined ? null : toPost(row);
      });
    },
    upsert(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(BoardPostInputSchema, input);
        const existing = id === undefined ? undefined : await lockPost(tx, tenantId, id);
        if (existing?.status === "archived") throw conflict("An archived post cannot be edited");
        const teamIds = requireUuids(data.audience.teamIds, "Team");
        if (teamIds.length > 0) {
          const found = await tx
            .select({ id: teams.id })
            .from(teams)
            .where(and(eq(teams.tenantId, tenantId), inArray(teams.id, teamIds)));
          expectAll(found.length, teamIds.length, "Team");
        }
        const values = {
          title: data.title,
          body: data.body,
          audienceEveryone: data.audience.everyone,
          audienceRoles: data.audience.roles,
          audienceTeamIds: teamIds,
          requiresConfirmation: data.requiresConfirmation,
        };
        const rows =
          existing === undefined
            ? await tx
                .insert(boardPosts)
                .values({ ...values, tenantId, authorPersonId: asUuid(ctx.actor.personId) })
                .returning()
            : await tx
                .update(boardPosts)
                .set({ ...values, updatedAt: sql`now()` })
                .where(and(eq(boardPosts.tenantId, tenantId), eq(boardPosts.id, existing.id)))
                .returning();
        return toPost(expectRow(rows, "BoardPost", id ?? "new"));
      });
    },
    publish(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const post = await lockPost(tx, tenantId, id);
        if (post.status !== "draft") throw conflict("Only a draft can be published");
        if (
          audienceIsEmpty({
            everyone: post.audienceEveryone,
            roles: post.audienceRoles as BoardPost["audience"]["roles"],
            teamIds: post.audienceTeamIds,
          })
        ) {
          throw validationError([
            { path: ["audience"], message: "The post must be addressed to somebody" },
          ]);
        }
        const rows = await tx
          .update(boardPosts)
          .set({ status: "published", publishedAt: sql`now()`, updatedAt: sql`now()` })
          .where(and(eq(boardPosts.tenantId, tenantId), eq(boardPosts.id, post.id)))
          .returning();
        return toPost(expectRow(rows, "BoardPost", id));
      });
    },
    archive(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const post = await lockPost(tx, tenantId, id);
        if (post.status !== "published") throw conflict("Only a published post can be archived");
        const rows = await tx
          .update(boardPosts)
          .set({ status: "archived", archivedAt: sql`now()`, updatedAt: sql`now()` })
          .where(and(eq(boardPosts.tenantId, tenantId), eq(boardPosts.id, post.id)))
          .returning();
        return toPost(expectRow(rows, "BoardPost", id));
      });
    },
    delete(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const post = await lockPost(tx, tenantId, id);
        if (post.status !== "draft") {
          throw conflict("Only a draft can be deleted; archive a published post");
        }
        // receipts go with the post (FK cascade)
        await tx
          .delete(boardPosts)
          .where(and(eq(boardPosts.tenantId, tenantId), eq(boardPosts.id, post.id)));
      });
    },
    markRead(ctx, id, options) {
      return base.write(ctx, async (tx, tenantId) => {
        const personId = asUuid(ctx.actor.personId);
        if (personId === null) {
          throw new ContractError("FORBIDDEN", "The actor has no person record in this tenant");
        }
        const post = await lockPost(tx, tenantId, id);
        if (post.status === "draft") throw conflict("A draft cannot be read yet");
        const confirm = options?.confirm === true;
        // the first `read_at` and an earlier confirmation are kept
        const rows = await tx
          .insert(boardReceipts)
          .values({
            tenantId,
            postId: post.id,
            personId,
            confirmedAt: confirm ? sql`now()` : null,
          })
          .onConflictDoUpdate({
            target: [boardReceipts.postId, boardReceipts.personId],
            set: {
              confirmedAt: sql`coalesce(${boardReceipts.confirmedAt}, ${confirm ? sql`now()` : sql`null`})`,
            },
          })
          .returning();
        return toReceipt(expectRow(rows, "BoardReceipt", id));
      });
    },
    listReceipts(ctx, filter) {
      const postId = filter.postId === undefined ? undefined : asUuid(filter.postId);
      const personId = filter.personId === undefined ? undefined : asUuid(filter.personId);
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        if (postId === null || personId === null) return [];
        return (
          await tx
            .select()
            .from(boardReceipts)
            .where(
              and(
                eq(boardReceipts.tenantId, tenantId),
                postId === undefined ? undefined : eq(boardReceipts.postId, postId),
                personId === undefined ? undefined : eq(boardReceipts.personId, personId),
              ),
            )
            .orderBy(boardReceipts.readAt, boardReceipts.personId)
        ).map(toReceipt);
      });
    },
  };
}
