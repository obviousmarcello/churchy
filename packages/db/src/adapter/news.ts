/**
 * DB adapter of module `news` (`PostRepo`, SDD §8.2, D-13). Public reads only see visible posts —
 * the SQL form of `isPubliclyVisible`: published, `published_at` not in the future, not expired.
 */
import {
  PageRequestSchema,
  PostInputSchema,
  PublishStatusSchema,
  isAnonymous,
  parseInput,
  type Ctx,
  type ListPage,
  type PageRequest,
  type Post,
  type PostRepo,
  type PublishStatus,
} from "@churchy/contracts";
import { and, count, desc, eq, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client";
import { posts } from "../schema";
import {
  asUuid,
  expectRow,
  isoInstant,
  isoInstantOrNull,
  requireUuid,
  type DbAdapterBase,
} from "./base";
import { dbPublishing, publiclyVisible } from "./publishing";

type Row = typeof posts.$inferSelect;
const ENTITY = "Post";

function toPost(row: Row): Post {
  return {
    id: row.id,
    tenantId: row.tenantId,
    slug: row.slug,
    title: row.title,
    lead: row.lead,
    body: row.body,
    coverMediaId: row.coverMediaId,
    categories: row.categories,
    expiresAt: isoInstantOrNull(row.expiresAt),
    status: row.status as PublishStatus, // the pg enum is generated from PublishStatusSchema
    publishedAt: isoInstantOrNull(row.publishedAt),
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

export function dbNews(base: DbAdapterBase): PostRepo {
  /** Tenant filter, plus public visibility for anonymous visitors. */
  const listed = (ctx: Ctx, tenantId: string, ...where: SQL[]) =>
    and(
      eq(posts.tenantId, tenantId),
      ...(isAnonymous(ctx) ? [publiclyVisible(posts)] : []),
      ...where,
    );

  const first = async (tx: Tx, where?: SQL) => {
    const rows = await tx.select().from(posts).where(where).limit(1);
    return rows[0] === undefined ? null : toPost(rows[0]);
  };

  const pageOf = (
    ctx: Ctx,
    query: PageRequest | undefined,
    where: (tenantId: string) => SQL | undefined,
    order: SQL[],
  ) => {
    const { page, pageSize } = parseInput(PageRequestSchema, query ?? {});
    const empty: ListPage<Post> = { items: [], total: 0, page, pageSize };
    return base.read(ctx, empty, async (tx, tenantId) => {
      const filter = where(tenantId);
      const [total] = await tx.select({ n: count() }).from(posts).where(filter);
      const rows = await tx
        .select()
        .from(posts)
        .where(filter)
        .orderBy(...order, desc(posts.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize);
      return { items: rows.map(toPost), total: total?.n ?? 0, page, pageSize };
    });
  };

  return {
    async listPublished(ctx, query) {
      const category = query?.category;
      return pageOf(
        ctx,
        query,
        (tenantId) =>
          and(
            eq(posts.tenantId, tenantId),
            publiclyVisible(posts),
            category === undefined
              ? undefined
              : sql`${posts.categories} @> ARRAY[${category}]::text[]`,
          ),
        [desc(posts.publishedAt)],
      );
    },
    getBySlug(ctx, slug) {
      return base.read(ctx, null, (tx, tenantId) =>
        first(tx, and(eq(posts.tenantId, tenantId), eq(posts.slug, slug), publiclyVisible(posts))),
      );
    },
    async list(ctx, query) {
      const status =
        query?.status === undefined ? undefined : parseInput(PublishStatusSchema, query.status);
      return pageOf(
        ctx,
        query,
        (tenantId) =>
          listed(ctx, tenantId, ...(status === undefined ? [] : [eq(posts.status, status)])),
        [desc(posts.updatedAt)],
      );
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return base.read(ctx, null, async (tx, tenantId) =>
        uuid === null ? null : first(tx, listed(ctx, tenantId, eq(posts.id, uuid))),
      );
    },
    upsert(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(PostInputSchema, input);
        const values = {
          ...data,
          coverMediaId: data.coverMediaId === null ? null : requireUuid(data.coverMediaId, "Media"),
          expiresAt: data.expiresAt === null ? null : new Date(data.expiresAt).toISOString(),
        };
        if (id === undefined) {
          // status/publishedAt keep their defaults (draft, null)
          const rows = await tx
            .insert(posts)
            .values({ ...values, tenantId })
            .returning();
          return toPost(expectRow(rows, ENTITY, "new"));
        }
        const uuid = requireUuid(id, ENTITY);
        const rows = await tx
          .update(posts)
          .set({ ...values, updatedAt: sql`now()` }) // publishing state unchanged
          .where(and(eq(posts.tenantId, tenantId), eq(posts.id, uuid)))
          .returning();
        return toPost(expectRow(rows, ENTITY, id));
      });
    },
    ...dbPublishing(base, posts, ENTITY),
  };
}
