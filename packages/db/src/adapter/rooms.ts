/**
 * DB adapter of module `rooms` (`RoomRepo`, SDD §23.1, §23.4, D-57): the room/resource catalog and
 * the service → room block mapping. Internal data: anonymous contexts get empty results.
 *
 * `service_room_blocks.room_ids` is an array without a foreign key, so the adapter checks that
 * every room belongs to the tenant on write and removes a deleted room from the mappings.
 */
import {
  RoomInputSchema,
  ServiceRoomBlockInputSchema,
  conflict,
  parseInput,
  type Room,
  type RoomRepo,
  type ServiceRoomBlock,
} from "@churchy/contracts";
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client";
import { bookings, media, people, rooms, serviceRoomBlocks } from "../schema";
import { asUuid, expectRow, requireUuid, type DbAdapterBase } from "./base";
import { expectAll, requireUuids, staffRead } from "./shared";

type RoomRow = typeof rooms.$inferSelect;
type BlockRow = typeof serviceRoomBlocks.$inferSelect;

function toRoom(row: RoomRow): Room {
  return {
    id: row.id,
    tenantId: row.tenantId,
    locationId: row.locationId,
    name: row.name,
    kind: row.kind as Room["kind"], // the pg enum is generated from the contract's room kinds
    capacity: row.capacity,
    features: row.features,
    photoMediaIds: row.photoMediaIds,
    accessibility: row.accessibility,
    managerPersonIds: row.managerPersonIds,
    approvalPolicy: row.approvalPolicy,
    rules: row.rules,
    active: row.active,
  };
}

function toBlock(row: BlockRow): ServiceRoomBlock {
  return {
    id: row.id,
    tenantId: row.tenantId,
    locationId: row.locationId,
    serviceType: row.serviceType,
    roomIds: row.roomIds,
    bufferBeforeMin: row.bufferBeforeMin,
    bufferAfterMin: row.bufferAfterMin,
  };
}

export function dbRooms(base: DbAdapterBase): RoomRepo {
  /** `NOT_FOUND` unless every id names a row of the tenant in `table`. */
  const assertOwned = async (
    tx: Tx,
    table: typeof rooms | typeof people | typeof media,
    tenantId: string,
    ids: readonly string[],
    entity: string,
  ): Promise<string[]> => {
    const uuids = requireUuids(ids, entity);
    if (uuids.length === 0) return uuids;
    const found = await tx
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.tenantId, tenantId), inArray(table.id, uuids)));
    expectAll(found.length, uuids.length, entity);
    return uuids;
  };

  return {
    list(ctx, filter = {}) {
      const location = filter.locationId === undefined ? undefined : asUuid(filter.locationId);
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        if (location === null) return [];
        const where: SQL[] = [eq(rooms.tenantId, tenantId)];
        if (location !== undefined) where.push(eq(rooms.locationId, location));
        if (filter.activeOnly) where.push(eq(rooms.active, true));
        const rows = await tx
          .select()
          .from(rooms)
          .where(and(...where))
          .orderBy(asc(rooms.name), asc(rooms.id));
        return rows.map(toRoom);
      });
    },
    get(ctx, id) {
      const uuid = asUuid(id);
      return staffRead(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const row = (
          await tx
            .select()
            .from(rooms)
            .where(and(eq(rooms.tenantId, tenantId), eq(rooms.id, uuid)))
        )[0];
        return row === undefined ? null : toRoom(row);
      });
    },
    upsert(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(RoomInputSchema, input);
        const values = {
          ...data,
          locationId: requireUuid(data.locationId, "Location"),
          managerPersonIds: await assertOwned(
            tx,
            people,
            tenantId,
            data.managerPersonIds,
            "Person",
          ),
          photoMediaIds: await assertOwned(tx, media, tenantId, data.photoMediaIds, "Media"),
        };
        if (id === undefined) {
          const rows = await tx
            .insert(rooms)
            .values({ ...values, tenantId })
            .returning();
          return toRoom(expectRow(rows, "Room", "new"));
        }
        const uuid = requireUuid(id, "Room");
        const rows = await tx
          .update(rooms)
          .set(values)
          .where(and(eq(rooms.tenantId, tenantId), eq(rooms.id, uuid)))
          .returning();
        return toRoom(expectRow(rows, "Room", id));
      });
    },
    delete(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, "Room");
        // lock the room: a booking created meanwhile either sees the room gone or is seen here
        expectRow(
          await tx
            .select({ id: rooms.id })
            .from(rooms)
            .where(and(eq(rooms.tenantId, tenantId), eq(rooms.id, uuid)))
            .for("update"),
          "Room",
          id,
        );
        const [open] = await tx
          .select({ id: bookings.id })
          .from(bookings)
          .where(
            and(
              eq(bookings.tenantId, tenantId),
              eq(bookings.roomId, uuid),
              inArray(bookings.status, ["pending", "approved"]),
              sql`${bookings.endsAt} > now()`,
            ),
          )
          .limit(1);
        if (open !== undefined)
          throw conflict("The room has future bookings; deactivate it instead");
        // a mapping that only names this room goes; in the others the room is removed
        await tx
          .delete(serviceRoomBlocks)
          .where(
            and(
              eq(serviceRoomBlocks.tenantId, tenantId),
              sql`${serviceRoomBlocks.roomIds} = array[${uuid}::uuid]`,
            ),
          );
        await tx
          .update(serviceRoomBlocks)
          .set({ roomIds: sql`array_remove(${serviceRoomBlocks.roomIds}, ${uuid}::uuid)` })
          .where(
            and(
              eq(serviceRoomBlocks.tenantId, tenantId),
              sql`${uuid}::uuid = any(${serviceRoomBlocks.roomIds})`,
            ),
          );
        await tx.delete(rooms).where(and(eq(rooms.tenantId, tenantId), eq(rooms.id, uuid)));
      });
    },

    listServiceBlocks(ctx) {
      return staffRead(base, ctx, [], async (tx, tenantId) => {
        const rows = await tx
          .select()
          .from(serviceRoomBlocks)
          .where(eq(serviceRoomBlocks.tenantId, tenantId))
          .orderBy(asc(serviceRoomBlocks.serviceType), asc(serviceRoomBlocks.id));
        return rows.map(toBlock);
      });
    },
    upsertServiceBlock(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(ServiceRoomBlockInputSchema, input);
        const values = {
          ...data,
          locationId: requireUuid(data.locationId, "Location"),
          roomIds: await assertOwned(tx, rooms, tenantId, data.roomIds, "Room"),
        };
        if (id === undefined) {
          const rows = await tx
            .insert(serviceRoomBlocks)
            .values({ ...values, tenantId })
            .returning();
          return toBlock(expectRow(rows, "ServiceRoomBlock", "new"));
        }
        const uuid = requireUuid(id, "ServiceRoomBlock");
        const rows = await tx
          .update(serviceRoomBlocks)
          .set(values)
          .where(and(eq(serviceRoomBlocks.tenantId, tenantId), eq(serviceRoomBlocks.id, uuid)))
          .returning();
        return toBlock(expectRow(rows, "ServiceRoomBlock", id));
      });
    },
    deleteServiceBlock(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, "ServiceRoomBlock");
        const rows = await tx
          .delete(serviceRoomBlocks)
          .where(and(eq(serviceRoomBlocks.tenantId, tenantId), eq(serviceRoomBlocks.id, uuid)))
          .returning({ id: serviceRoomBlocks.id });
        expectRow(rows, "ServiceRoomBlock", id);
      });
    },
  };
}
