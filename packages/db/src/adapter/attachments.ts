/**
 * DB adapter of module `attachments` (`AttachmentRepo`, SDD §24.2, §24.5, D-65): the metadata of
 * sheet music, charts and audio of songs, arrangements, plans and plan items. Internal only —
 * anonymous contexts get nothing, and nothing here is ever public.
 *
 * Takedown (D-65 AC5): `disableByHash` records the hash in `attachment_takedowns` and disables the
 * attachments with it; `create` refuses a blocked hash (CONFLICT). The block is per tenant.
 *
 * Storage seam: this adapter persists metadata only. A file attachment points at a `media` row
 * (`media_id`, whose `storage_key` is `t/<tenant_id>/…`), an external one at a `url`; the bytes
 * live in object storage. Handing a file to a browser (a signed URL that expires after 5 minutes,
 * audited, never listed on public surfaces, D-65 AC4) is a storage-layer concern of the web app
 * (`apps/web/server/attachment-storage.ts`, route `/munkater/csatolmany/<id>`): the repository
 * has no method that returns a download link.
 *
 * `owner_id` is polymorphic (`owner_type`), so it has no FK: the adapter checks that the owner
 * belongs to the tenant on create, and the repositories that delete owners remove their
 * attachments. A new upload with the same `(owner, label)` supersedes the previous version
 * (version + 1); deleting a version re-links the newer one to the older one.
 */
import {
  AttachmentInputSchema,
  conflict,
  huCollator,
  parseInput,
  type Attachment,
  type AttachmentOwnerType,
  type AttachmentRepo,
} from "@churchy/contracts";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Tx } from "../client";
import {
  arrangements,
  attachmentTakedowns,
  attachments,
  media,
  people,
  planItems,
  servicePlans,
  songs,
} from "../schema";
import { asUuid, expectRow, isoInstant, requireUuid, type DbAdapterBase } from "./base";
import { staffRead } from "./shared";

type Row = typeof attachments.$inferSelect;

function toAttachment(row: Row): Attachment {
  return {
    id: row.id,
    tenantId: row.tenantId,
    ownerType: row.ownerType as Attachment["ownerType"], // pg enum generated from the contract
    ownerId: row.ownerId,
    mediaId: row.mediaId,
    url: row.url,
    kind: row.kind as Attachment["kind"],
    label: row.label,
    part: row.part,
    key: row.key as Attachment["key"], // validated by MusicalKeySchema on the way in
    version: row.version,
    supersedesId: row.supersedesId,
    rightsConfirmedBy: row.rightsConfirmedBy,
    contentHash: row.contentHash,
    disabled: row.disabled,
    createdAt: isoInstant(row.createdAt),
  };
}

/** The table that holds owners of each type. */
const OWNER_TABLES = {
  song: songs,
  arrangement: arrangements,
  plan: servicePlans,
  plan_item: planItems,
} as const satisfies Record<AttachmentOwnerType, { id: unknown; tenantId: unknown }>;

export function dbAttachments(base: DbAdapterBase): AttachmentRepo {
  const assertOwner = async (
    tx: Tx,
    tenantId: string,
    ownerType: AttachmentOwnerType,
    ownerId: string,
  ) => {
    const uuid = requireUuid(ownerId, ownerType);
    const table = OWNER_TABLES[ownerType];
    expectRow(
      await tx
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.tenantId, tenantId), eq(table.id, uuid)))
        .limit(1),
      ownerType,
      ownerId,
    );
    return uuid;
  };

  return {
    listByOwner(ctx, owner, options = {}) {
      const ownerId = asUuid(owner.ownerId);
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        if (ownerId === null) return [];
        const rows = (
          await tx
            .select()
            .from(attachments)
            .where(
              and(
                eq(attachments.tenantId, tenantId),
                eq(attachments.ownerType, owner.ownerType),
                eq(attachments.ownerId, ownerId),
                options.includeDisabled ? undefined : eq(attachments.disabled, false),
              ),
            )
        ).map(toAttachment);
        // newest version per label (among the listed ones), unless the whole history is wanted
        const latest = options.history
          ? rows
          : rows.filter((a) => !rows.some((b) => b.label === a.label && b.version > a.version));
        return latest.sort((a, b) => huCollator.compare(a.label, b.label) || b.version - a.version);
      });
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return staffRead(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const row = (
          await tx
            .select()
            .from(attachments)
            .where(and(eq(attachments.tenantId, tenantId), eq(attachments.id, uuid)))
        )[0];
        return row === undefined ? null : toAttachment(row);
      });
    },
    create(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { rightsConfirmed: _confirmed, ...data } = parseInput(AttachmentInputSchema, input);
        const ownerId = await assertOwner(tx, tenantId, data.ownerType, data.ownerId);
        const mediaId = data.mediaId === null ? null : requireUuid(data.mediaId, "Media");
        if (mediaId !== null) {
          expectRow(
            await tx
              .select({ id: media.id })
              .from(media)
              .where(and(eq(media.tenantId, tenantId), eq(media.id, mediaId))),
            "Media",
            mediaId,
          );
        }
        if (data.contentHash !== null) {
          const blocked = await tx
            .select({ h: attachmentTakedowns.contentHash })
            .from(attachmentTakedowns)
            .where(
              and(
                eq(attachmentTakedowns.tenantId, tenantId),
                eq(attachmentTakedowns.contentHash, data.contentHash),
              ),
            )
            .limit(1);
          if (blocked.length > 0) {
            throw conflict("This file was taken down and cannot be attached again");
          }
        }
        const confirmedBy = requireUuid(data.rightsConfirmedBy, "Person");
        expectRow(
          await tx
            .select({ id: people.id })
            .from(people)
            .where(and(eq(people.tenantId, tenantId), eq(people.id, confirmedBy))),
          "Person",
          confirmedBy,
        );
        // two uploads of one label at once must not both become version 1
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`attachments:${tenantId}:${ownerId}:${data.label}`}, 0))`,
        );
        const previous = (
          await tx
            .select({ id: attachments.id, version: attachments.version })
            .from(attachments)
            .where(
              and(
                eq(attachments.tenantId, tenantId),
                eq(attachments.ownerType, data.ownerType),
                eq(attachments.ownerId, ownerId),
                eq(attachments.label, data.label),
              ),
            )
            .orderBy(desc(attachments.version))
            .limit(1)
        )[0];
        const rows = await tx
          .insert(attachments)
          .values({
            tenantId,
            ownerType: data.ownerType,
            ownerId,
            mediaId,
            url: data.url,
            kind: data.kind,
            label: data.label,
            part: data.part,
            key: data.key,
            version: (previous?.version ?? 0) + 1,
            supersedesId: previous?.id ?? null,
            rightsConfirmedBy: confirmedBy,
            contentHash: data.contentHash,
          })
          .returning();
        return toAttachment(expectRow(rows, "Attachment", "new"));
      });
    },
    disableByHash(ctx, contentHash, reason = null) {
      return base.write(ctx, async (tx, tenantId) => {
        if (contentHash.trim() === "") throw conflict("A content hash is required");
        const by = asUuid(ctx.actor.personId);
        await tx
          .insert(attachmentTakedowns)
          .values({ tenantId, contentHash, reason, createdBy: by })
          .onConflictDoNothing();
        const rows = await tx
          .update(attachments)
          .set({ disabled: true })
          .where(
            and(
              eq(attachments.tenantId, tenantId),
              eq(attachments.contentHash, contentHash),
              eq(attachments.disabled, false),
            ),
          )
          .returning({ id: attachments.id });
        return rows.length;
      });
    },
    isHashBlocked(ctx, contentHash) {
      return staffRead(base, ctx, false, async (tx, tenantId) => {
        const rows = await tx
          .select({ h: attachmentTakedowns.contentHash })
          .from(attachmentTakedowns)
          .where(
            and(
              eq(attachmentTakedowns.tenantId, tenantId),
              eq(attachmentTakedowns.contentHash, contentHash),
            ),
          )
          .limit(1);
        return rows.length > 0;
      });
    },
    delete(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, "Attachment");
        const row = expectRow(
          await tx
            .select({ supersedesId: attachments.supersedesId })
            .from(attachments)
            .where(and(eq(attachments.tenantId, tenantId), eq(attachments.id, uuid)))
            .for("update"),
          "Attachment",
          id,
        );
        // the version that superseded this one now supersedes this one's predecessor (before the
        // delete: the FK is checked at the end of the statement)
        await tx
          .update(attachments)
          .set({ supersedesId: row.supersedesId })
          .where(and(eq(attachments.tenantId, tenantId), eq(attachments.supersedesId, uuid)));
        await tx
          .delete(attachments)
          .where(and(eq(attachments.tenantId, tenantId), eq(attachments.id, uuid)));
      });
    },
  };
}
