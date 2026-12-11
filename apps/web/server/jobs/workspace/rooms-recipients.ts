import type { OutboxRecipient, Room } from "@churchy/contracts";

/**
 * Who hears about a room: its managers (people), or, when nobody is assigned, the room-manager
 * mailbox (SDD §23.5). Shared by the room jobs.
 */
export function roomManagerRecipients(room: Pick<Room, "managerPersonIds">): OutboxRecipient[] {
  return room.managerPersonIds.length > 0
    ? room.managerPersonIds.map((personId) => ({ kind: "person" as const, personId }))
    : [{ kind: "persona", persona: "roomManagers" }];
}
