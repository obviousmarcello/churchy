/**
 * DB adapter of module `media` (`MediaRepo`, SDD §8.2): the metadata of the media library. The
 * files themselves stay in object storage (`t/<tenant_id>/…`, storage layer); this adapter only
 * persists what the upload recorded. Anonymous visitors only see `visibility = 'public'` items
 * and never the library list.
 */
import {
  IdSchema,
  MediaCreateInputSchema,
  MediaUpdateInputSchema,
  PageRequestSchema,
  conflict,
  isAnonymous,
  parseInput,
  validationError,
  type Ctx,
  type ListPage,
  type Media,
  type MediaKind,
  type MediaRepo,
} from "@churchy/contracts";
import { and, count, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { media } from "../schema";
import { asUuid, expectRow, isoInstant, requireUuid, type DbAdapterBase } from "./base";
import { pgErrorOf } from "./errors";

type Row = typeof media.$inferSelect;
const ENTITY = "Media";
const IdListSchema = IdSchema.array();

function toMedia(row: Row): Media {
  return {
    id: row.id,
    tenantId: row.tenantId,
    kind: row.kind as MediaKind, // the pg enum is generated from MediaKindSchema
    filename: row.filename,
    mimeType: row.mimeType,
    storageKey: row.storageKey,
    variants: row.variants,
    width: row.width,
    height: row.height,
    bytes: row.bytes,
    alt: row.alt,
    decorative: row.decorative,
    caption: row.caption,
    peopleConsent: row.peopleConsent,
    visibility: row.visibility as Media["visibility"],
    uploadedBy: row.uploadedBy,
    createdAt: isoInstant(row.createdAt),
  };
}

const needsAlt = (m: Pick<Media, "kind" | "decorative" | "alt">) =>
  m.kind === "image" && !m.decorative && (m.alt ?? "").trim().length === 0;

export function dbMedia(base: DbAdapterBase): MediaRepo {
  /** Tenant filter, plus public items only for anonymous visitors. */
  const visible = (ctx: Ctx, tenantId: string, ...where: SQL[]) =>
    and(
      eq(media.tenantId, tenantId),
      ...(isAnonymous(ctx) ? [eq(media.visibility, "public")] : []),
      ...where,
    );

  return {
    get(ctx, id) {
      const uuid = asUuid(id);
      return base.read(ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const rows = await tx
          .select()
          .from(media)
          .where(visible(ctx, tenantId, eq(media.id, uuid)))
          .limit(1);
        return rows[0] === undefined ? null : toMedia(rows[0]);
      });
    },
    async getMany(ctx, ids) {
      const wanted = parseInput(IdListSchema, ids);
      const uuids = [...new Set(wanted.map(asUuid).filter((id): id is string => id !== null))];
      return base.read(ctx, [] as Media[], async (tx, tenantId) => {
        if (uuids.length === 0) return [];
        const rows = await tx
          .select()
          .from(media)
          .where(visible(ctx, tenantId, inArray(media.id, uuids)));
        const byId = new Map(rows.map((row) => [row.id, toMedia(row)]));
        // In the order asked for; unknown and foreign ids are skipped.
        return wanted.flatMap((id) => {
          const uuid = asUuid(id);
          const item = uuid === null ? undefined : byId.get(uuid);
          return item === undefined ? [] : [item];
        });
      });
    },
    async list(ctx, query) {
      const { page, pageSize } = parseInput(PageRequestSchema, query ?? {});
      const empty: ListPage<Media> = { items: [], total: 0, page, pageSize };
      if (isAnonymous(ctx)) return base.read(ctx, empty, async () => empty);
      return base.read(ctx, empty, async (tx, tenantId) => {
        const where = and(
          eq(media.tenantId, tenantId),
          query?.kind === undefined ? undefined : eq(media.kind, query.kind),
        );
        const [total] = await tx.select({ n: count() }).from(media).where(where);
        const rows = await tx
          .select()
          .from(media)
          .where(where)
          .orderBy(desc(media.createdAt), desc(media.id))
          .limit(pageSize)
          .offset((page - 1) * pageSize);
        return { items: rows.map(toMedia), total: total?.n ?? 0, page, pageSize };
      });
    },
    create(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(MediaCreateInputSchema, input);
        const rows = await tx
          .insert(media)
          .values({ ...data, tenantId, uploadedBy: asUuid(ctx.actor.userId) })
          .returning();
        return toMedia(expectRow(rows, ENTITY, "new"));
      });
    },
    update(ctx, id, patch) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, ENTITY);
        const data = parseInput(MediaUpdateInputSchema, patch);
        const defined: Partial<typeof media.$inferInsert> = Object.fromEntries(
          Object.entries(data).filter(([, v]) => v !== undefined),
        );
        const where = and(eq(media.tenantId, tenantId), eq(media.id, uuid));
        const current = expectRow(
          await tx.select().from(media).where(where).limit(1).for("update"),
          ENTITY,
          id,
        );
        if (
          needsAlt({
            kind: toMedia(current).kind,
            decorative: defined.decorative ?? current.decorative,
            alt: defined.alt === undefined ? current.alt : defined.alt,
          })
        ) {
          throw validationError([
            { path: ["alt"], message: "Images need alt text or must be marked decorative" },
          ]);
        }
        if (Object.keys(defined).length === 0) return toMedia(current);
        const rows = await tx.update(media).set(defined).where(where).returning();
        return toMedia(expectRow(rows, ENTITY, id));
      });
    },
    delete(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, ENTITY);
        let rows: { id: string }[];
        try {
          rows = await tx
            .delete(media)
            .where(and(eq(media.tenantId, tenantId), eq(media.id, uuid)))
            .returning({ id: media.id });
        } catch (error) {
          // Still the cover, PDF or photo of a post, event, announcement or location.
          if (pgErrorOf(error)?.code === "23503") throw conflict("The media item is still in use");
          throw error;
        }
        expectRow(rows, ENTITY, id);
      });
    },
    usage(ctx) {
      const none = { bytes: 0, count: 0 };
      if (isAnonymous(ctx)) return base.read(ctx, none, async () => none);
      return base.read(ctx, none, async (tx, tenantId) => {
        const [row] = await tx
          .select({ bytes: sql<string>`coalesce(sum(${media.bytes}), 0)::text`, n: count() })
          .from(media)
          .where(eq(media.tenantId, tenantId));
        return { bytes: Number(row?.bytes ?? 0), count: row?.n ?? 0 };
      });
    },
  };
}
