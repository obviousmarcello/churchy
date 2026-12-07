/**
 * DB adapter of module `notifications` (`NotificationRepo`, SDD §26.1, D-54): the in-app
 * notification centre and the per-kind channel preferences.
 *
 * - `notifications` is a tenant table (`churchy_app`). Reads and read-marks are scoped to the ctx
 *   actor's own user (another user's notification is `NOT_FOUND`), on top of the tenant filter.
 *   `create` is the system fan-out: any user with a profile can be notified from a tenant ctx.
 *   Payloads are short scalars by contract (no HR/pastoral content, D-54 AC4); the `link` is an
 *   app-relative path (CHECK constraint).
 * - `notification_prefs` is a platform table: preferences belong to the user, not to a church, so
 *   they go through the platform role (`DbDeps.platform`). Migration 0036 lets that role read and
 *   write the rows of users with an active membership in the declared tenant only. An
 *   organization or platform ctx has no preferences here (empty); the mock returns the actor's.
 * - Delivery (email, web push, digests) is `packages/notify` and the jobs worker, not this adapter.
 */
import {
  NotificationInputSchema,
  NotificationPrefInputSchema,
  isAnonymous,
  parseInput,
  type Ctx,
  type Notification,
  type NotificationPref,
  type NotificationRepo,
} from "@churchy/contracts";
import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";
import { notificationPrefs, notifications } from "../schema";
import { asUuid, expectRow, isoInstant, isoInstantOrNull, requireUuid } from "./base";
import type { DbDeps } from "./platform-base";
import { staffRead } from "./shared";

type Row = typeof notifications.$inferSelect;
type PrefRow = typeof notificationPrefs.$inferSelect;

function toNotification(row: Row): Notification {
  return {
    id: row.id,
    tenantId: row.tenantId,
    userId: row.userId,
    kind: row.kind as Notification["kind"], // the pg enum is generated from the contract enum
    payload: row.payload,
    link: row.link,
    createdAt: isoInstant(row.createdAt),
    readAt: isoInstantOrNull(row.readAt),
  };
}

function toPref(row: PrefRow): NotificationPref {
  return {
    userId: row.userId,
    kind: row.kind as NotificationPref["kind"],
    channels: row.channels as NotificationPref["channels"],
    digest: row.digest,
  };
}

/** The ctx actor's user id as a uuid; null for anonymous visitors (and for a non-uuid id). */
const actorUser = (ctx: Ctx): string | null => (isAnonymous(ctx) ? null : asUuid(ctx.actor.userId));

export function dbNotifications({ base, platform }: DbDeps): NotificationRepo {
  return {
    list(ctx, options = {}) {
      const userId = actorUser(ctx);
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        if (userId === null) return [];
        if (options.limit !== undefined && Math.max(0, options.limit) === 0) return [];
        const query = tx
          .select()
          .from(notifications)
          .where(
            and(
              eq(notifications.tenantId, tenantId),
              eq(notifications.userId, userId),
              options.unreadOnly ? isNull(notifications.readAt) : undefined,
            ),
          )
          .orderBy(desc(notifications.createdAt), desc(notifications.id));
        const rows =
          options.limit === undefined ? await query : await query.limit(Math.floor(options.limit));
        return rows.map(toNotification);
      });
    },
    unreadCount(ctx) {
      const userId = actorUser(ctx);
      return staffRead(base, ctx, 0, async (tx, tenantId) => {
        if (userId === null) return 0;
        const [row] = await tx
          .select({ n: count() })
          .from(notifications)
          .where(
            and(
              eq(notifications.tenantId, tenantId),
              eq(notifications.userId, userId),
              isNull(notifications.readAt),
            ),
          );
        return row?.n ?? 0;
      });
    },
    create(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(NotificationInputSchema, input);
        const rows = await tx
          .insert(notifications)
          .values({ ...data, userId: requireUuid(data.userId, "User"), tenantId })
          .returning();
        return toNotification(expectRow(rows, "Notification", "new"));
      });
    },
    markRead(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const userId = actorUser(ctx);
        const uuid = requireUuid(id, "Notification");
        if (userId === null) expectRow([], "Notification", id);
        const own = and(
          eq(notifications.tenantId, tenantId),
          eq(notifications.userId, userId!),
          eq(notifications.id, uuid),
        );
        const row = expectRow(
          await tx.select({ readAt: notifications.readAt }).from(notifications).where(own),
          "Notification",
          id,
        );
        if (row.readAt === null) {
          await tx
            .update(notifications)
            .set({ readAt: sql`now()` })
            .where(own);
        }
      });
    },
    markAllRead(ctx) {
      return base.write(ctx, async (tx, tenantId) => {
        const userId = actorUser(ctx);
        if (userId === null) return 0;
        const rows = await tx
          .update(notifications)
          .set({ readAt: sql`now()` })
          .where(
            and(
              eq(notifications.tenantId, tenantId),
              eq(notifications.userId, userId),
              isNull(notifications.readAt),
            ),
          )
          .returning({ id: notifications.id });
        return rows.length;
      });
    },

    getPrefs(ctx) {
      const userId = actorUser(ctx);
      return platform.read(ctx, [], async (tx) => {
        if (userId === null) return [];
        const rows = await tx
          .select()
          .from(notificationPrefs)
          .where(eq(notificationPrefs.userId, userId))
          .orderBy(asc(notificationPrefs.kind));
        return rows.map(toPref);
      });
    },
    setPref(ctx, input) {
      return platform.write(ctx, async (tx) => {
        const userId = actorUser(ctx);
        if (userId === null) expectRow([], "User", "actor");
        const data = parseInput(NotificationPrefInputSchema, input);
        const rows = await tx
          .insert(notificationPrefs)
          .values({ ...data, userId: userId! })
          .onConflictDoUpdate({
            target: [notificationPrefs.userId, notificationPrefs.kind],
            set: { channels: data.channels, digest: data.digest },
          })
          .returning();
        return toPref(expectRow(rows, "NotificationPref", data.kind));
      });
    },
  };
}
