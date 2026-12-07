/**
 * Shared pieces of the publishable website content (news posts, pages — and the announcements
 * pattern they follow): the SQL form of `isPubliclyVisible` and publish / unpublish / delete.
 */
import {
  IsoDateTimeSchema,
  conflict,
  parseInput,
  type Ctx,
  type PublishStatus,
} from "@churchy/contracts";
import { and, eq, gt, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import type { pages, posts } from "../schema";
import { expectRow, requireUuid, type DbAdapterBase } from "./base";
import { pgErrorOf } from "./errors";

/** Tables with `tenant_id`, `status`, `published_at`, `updated_at`. */
type PublishableTable = typeof posts | typeof pages;

/**
 * Publicly visible rows (SDD §8.2): published, `published_at` not in the future and — where the
 * table has an expiry — not expired.
 */
export function publiclyVisible(table: PublishableTable): SQL {
  const published = and(eq(table.status, "published"), lte(table.publishedAt, sql`now()`)) as SQL;
  if (!("expiresAt" in table)) return published;
  return and(published, or(isNull(table.expiresAt), gt(table.expiresAt, sql`now()`))) as SQL;
}

export function dbPublishing(base: DbAdapterBase, table: PublishableTable, entity: string) {
  // Both tables share the columns used below; one cast keeps drizzle's table types simple.
  const t = table as typeof posts;

  const setState = (
    ctx: Ctx,
    id: string,
    state: () => { status: PublishStatus; publishedAt: string | SQL | null },
  ) =>
    base.write(ctx, async (tx, tenantId) => {
      const uuid = requireUuid(id, entity);
      const rows = await tx
        .update(t)
        .set({ ...state(), updatedAt: sql`now()` })
        .where(and(eq(t.tenantId, tenantId), eq(t.id, uuid)))
        .returning({ id: t.id });
      expectRow(rows, entity, id);
    });

  return {
    publish(ctx: Ctx, id: string, at?: string) {
      return setState(ctx, id, () => ({
        status: "published",
        publishedAt:
          at === undefined ? sql`now()` : new Date(parseInput(IsoDateTimeSchema, at)).toISOString(),
      }));
    },
    unpublish(ctx: Ctx, id: string) {
      return setState(ctx, id, () => ({ status: "draft", publishedAt: null }));
    },
    delete(ctx: Ctx, id: string) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, entity);
        let rows: { id: string }[];
        try {
          rows = await tx
            .delete(t)
            .where(and(eq(t.tenantId, tenantId), eq(t.id, uuid)))
            .returning({ id: t.id });
        } catch (error) {
          // e.g. a page that still has sub-pages: the foreign key blocks the delete
          if (pgErrorOf(error)?.code === "23503") throw conflict(`${entity} is still in use`);
          throw error;
        }
        expectRow(rows, entity, id);
      });
    },
  };
}
