/**
 * DB adapter of module `pages` (`PageRepo`, SDD §8.2, D-16). Public reads only see visible pages
 * (published, `published_at` not in the future; pages have no expiry). Pages are ordered by
 * `sort`, then title (Hungarian collation: the title column is `hu-HU-x-icu`).
 */
import {
  PageInputSchema,
  isAnonymous,
  parseInput,
  validationError,
  type Ctx,
  type Page,
  type PageRepo,
  type PageSummary,
  type PublishStatus,
} from "@churchy/contracts";
import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client";
import { pages } from "../schema";
import {
  asUuid,
  expectRow,
  isoInstant,
  isoInstantOrNull,
  requireUuid,
  type DbAdapterBase,
} from "./base";
import { dbPublishing, publiclyVisible } from "./publishing";

type Row = typeof pages.$inferSelect;
const ENTITY = "Page";

function toPage(row: Row): Page {
  return {
    id: row.id,
    tenantId: row.tenantId,
    slug: row.slug,
    title: row.title,
    blocks: row.blocks,
    parentId: row.parentId,
    riteKey: row.riteKey,
    seo: row.seo,
    sort: row.sort,
    status: row.status as PublishStatus, // the pg enum is generated from PublishStatusSchema
    publishedAt: isoInstantOrNull(row.publishedAt),
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

/** Deepest sub-page nesting the parent walk follows before assuming a cycle. */
const MAX_DEPTH = 32;

export function dbPages(base: DbAdapterBase): PageRepo {
  const ordered = [asc(pages.sort), asc(pages.title), asc(pages.id)];

  /** Tenant filter, plus public visibility for anonymous visitors. */
  const listed = (ctx: Ctx, tenantId: string, ...where: SQL[]) =>
    and(
      eq(pages.tenantId, tenantId),
      ...(isAnonymous(ctx) ? [publiclyVisible(pages)] : []),
      ...where,
    );

  const first = async (tx: Tx, where: SQL | undefined) => {
    const rows = await tx.select().from(pages).where(where).limit(1);
    return rows[0] === undefined ? null : toPage(rows[0]);
  };

  /** A page may not become its own ancestor (the navigation tree would loop). */
  const assertNoCycle = async (tx: Tx, tenantId: string, id: string, parentId: string) => {
    let current: string | null = parentId;
    for (let depth = 0; current !== null && depth < MAX_DEPTH; depth += 1) {
      if (current === id) {
        throw validationError([
          { path: ["parentId"], message: "A page cannot be its own ancestor" },
        ]);
      }
      const rows: { parentId: string | null }[] = await tx
        .select({ parentId: pages.parentId })
        .from(pages)
        .where(and(eq(pages.tenantId, tenantId), eq(pages.id, current)))
        .limit(1);
      current = rows[0]?.parentId ?? null;
    }
  };

  return {
    getBySlug(ctx, slug) {
      return base.read(ctx, null, (tx, tenantId) =>
        first(tx, and(eq(pages.tenantId, tenantId), eq(pages.slug, slug), publiclyVisible(pages))),
      );
    },
    listPublished(ctx) {
      return base.read(ctx, [] as PageSummary[], async (tx, tenantId) => {
        const rows = await tx
          .select({
            id: pages.id,
            slug: pages.slug,
            title: pages.title,
            parentId: pages.parentId,
            riteKey: pages.riteKey,
            sort: pages.sort,
          })
          .from(pages)
          .where(and(eq(pages.tenantId, tenantId), publiclyVisible(pages)))
          .orderBy(...ordered);
        return rows;
      });
    },
    list(ctx) {
      return base.read(ctx, [] as Page[], async (tx, tenantId) =>
        (
          await tx
            .select()
            .from(pages)
            .where(listed(ctx, tenantId))
            .orderBy(...ordered)
        ).map(toPage),
      );
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return base.read(ctx, null, async (tx, tenantId) =>
        uuid === null ? null : first(tx, listed(ctx, tenantId, eq(pages.id, uuid))),
      );
    },
    upsert(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(PageInputSchema, input);
        const values = {
          ...data,
          parentId: data.parentId === null ? null : requireUuid(data.parentId, ENTITY),
        };
        if (id === undefined) {
          // status/publishedAt keep their defaults (draft, null)
          const rows = await tx
            .insert(pages)
            .values({ ...values, tenantId })
            .returning();
          return toPage(expectRow(rows, ENTITY, "new"));
        }
        const uuid = requireUuid(id, ENTITY);
        if (values.parentId !== null) await assertNoCycle(tx, tenantId, uuid, values.parentId);
        const rows = await tx
          .update(pages)
          .set({ ...values, updatedAt: sql`now()` }) // publishing state unchanged
          .where(and(eq(pages.tenantId, tenantId), eq(pages.id, uuid)))
          .returning();
        return toPage(expectRow(rows, ENTITY, id));
      });
    },
    ...dbPublishing(base, pages, ENTITY),
  };
}
