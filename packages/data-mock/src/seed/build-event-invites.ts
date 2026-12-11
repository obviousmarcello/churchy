/** Demo event invitations and reminders (D-59): team events invite the team, with a few answers. */
import type { EventInvitation } from "@churchy/contracts";
import type { Build } from "./context";

const RESPONSES: EventInvitation["response"][] = ["yes", "pending", "maybe", "no", "yes"];

export function buildEventInvites(b: Build): void {
  const { ds, tid, c } = b;
  const now = c.ago(0, "08:00");
  const upcoming = ds.events
    .filter(
      (e) =>
        e.tenantId === tid &&
        e.teamId !== null &&
        e.status === "published" &&
        e.rrule === null &&
        e.startsAt > now,
    )
    .sort((x, y) => x.startsAt.localeCompare(y.startsAt))
    .slice(0, 2);

  for (const event of upcoming) {
    const members = ds.teamMembers
      .filter((m) => m.tenantId === tid && m.teamId === event.teamId)
      .slice(0, 5);
    members.forEach((m, i) => {
      const response = RESPONSES[i % RESPONSES.length] ?? "pending";
      ds.eventInvitations.push({
        tenantId: tid,
        eventId: event.id,
        personId: m.personId,
        teamId: event.teamId,
        response,
        respondedAt: response === "pending" ? null : c.ago(1, "19:00"),
        invitedByPersonId: b.personaPerson.get("vezeto") ?? null,
        createdAt: c.ago(3, "09:00"),
      });
    });
    if (members.length > 0) {
      ds.eventReminders.push(
        { tenantId: tid, eventId: event.id, offsetMinutes: 1440 },
        { tenantId: tid, eventId: event.id, offsetMinutes: 60 },
      );
    }
  }
}
