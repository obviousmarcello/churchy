/**
 * DB adapter of module `outbox` (`OutboxRepo`, D-54, SDD §26): stored outgoing email and push
 * messages. `outbox` is a tenant table (`churchy_app`, RLS); an organization or platform ctx reads
 * nothing and anonymous visitors cannot read or write. Params are short scalars by contract
 * (`assertSafeParams`: no HR/pastoral content); `not_before` holds a message back for the
 * sending worker.
 */
import {
  LONG_TEXT_PARAMS,
  assertSafeParams,
  type OutboxEntry,
  type OutboxRepo,
} from "@churchy/contracts";
import { desc, eq } from "drizzle-orm";
import { outbox } from "../schema";
import { expectRow, isoInstant, isoInstantOrNull, type DbAdapterBase } from "./base";
import { staffRead } from "./shared";

type Row = typeof outbox.$inferSelect;

function toEntry(row: Row): OutboxEntry {
  const notBefore = isoInstantOrNull(row.notBefore);
  return {
    id: row.id,
    at: isoInstant(row.at),
    channel: row.channel as OutboxEntry["channel"], // CHECK constraint
    template: row.template as OutboxEntry["template"],
    recipient: row.recipient,
    tenantId: row.tenantId,
    params: row.params,
    ...(notBefore === null ? {} : { notBefore }),
  };
}

export function dbOutbox(base: DbAdapterBase): OutboxRepo {
  return {
    append(ctx, entry) {
      return base.write(ctx, async (tx, tenantId) => {
        assertSafeParams(entry.params, LONG_TEXT_PARAMS[entry.template]);
        const rows = await tx
          .insert(outbox)
          .values({
            tenantId,
            ...(entry.at === undefined ? {} : { at: entry.at }),
            channel: entry.channel,
            template: entry.template,
            recipient: entry.recipient,
            params: entry.params,
            notBefore: entry.notBefore ?? null,
          })
          .returning();
        return toEntry(expectRow(rows, "Outbox", "new"));
      });
    },
    list(ctx, options = {}) {
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        const limit =
          options.limit === undefined ? undefined : Math.max(0, Math.floor(options.limit));
        if (limit === 0) return [];
        const query = tx
          .select()
          .from(outbox)
          .where(eq(outbox.tenantId, tenantId))
          .orderBy(desc(outbox.at), desc(outbox.id));
        const rows = limit === undefined ? await query : await query.limit(limit);
        return rows.map(toEntry);
      });
    },
  };
}
