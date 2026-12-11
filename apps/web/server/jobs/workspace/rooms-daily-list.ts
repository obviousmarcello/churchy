/**
 * Facility daily list (D-62 AC1, SDD §23.5). Every day at 06:30 Budapest each room manager gets
 * the day's approved bookings of the rooms they manage (time, unlock time, who and how many, setup
 * notes) as an email plus an in-app notification (`facilityDailyList`). Rooms nobody manages go
 * to the room-manager mailbox. Nothing is sent on days without bookings.
 *
 * Idempotent per recipient and Budapest day: `notify()` claims
 * `rooms-daily-list:<personId | unassigned>:<date>` through `jobMarkers`, so a re-run or retry
 * sends nothing twice. The lists are built by `@churchy/booking` (`dailyListEntries`,
 * `groupDailyLists`, `encodeDailyList`).
 */
import {
  dailyListEntries,
  encodeDailyList,
  groupDailyLists,
  localToInstant,
} from "@churchy/booking";
import { addDays, formatDateLong, todayInBudapest } from "@churchy/hu";
import type { JobContext, JobResult } from "./runner";
import type { WorkspaceJob } from "./registry";
import { notify } from "../../notify";

const QUEUE = "rooms-daily-list";

async function runDailyList(job: JobContext): Promise<JobResult> {
  const { ctx, repos, now } = job;
  const date = todayInBudapest(now);
  const [rooms, bookings] = await Promise.all([
    repos.rooms.list(ctx),
    repos.bookings.list(ctx, {
      from: localToInstant(date, "00:00"),
      to: localToInstant(addDays(date, 1), "00:00"),
      statuses: ["approved"],
    }),
  ]);
  const active = new Set(rooms.filter((r) => r.active).map((r) => r.id));
  const names = new Map(rooms.map((r) => [r.id, r.name]));
  const entries = dailyListEntries(
    bookings.filter((b) => active.has(b.roomId)),
    date,
  );
  const groups = groupDailyLists(entries, rooms);

  let done = 0;
  let failed = 0;
  for (const group of groups) {
    try {
      const { list, omitted } = encodeDailyList(group.entries, (id) => names.get(id) ?? "");
      const result = await notify(job, {
        kind: "facilityDailyList",
        recipients:
          group.personId === null
            ? [{ kind: "persona", persona: "roomManagers" }]
            : [{ kind: "person", personId: group.personId }],
        template: "booking.dailyList",
        params: {
          date: formatDateLong(date),
          count: group.entries.length,
          list,
          more: omitted,
        },
        link: `/munkater/foglalas?datum=${date}`,
        dedupeKey: `${QUEUE}:${group.personId ?? "unassigned"}:${date}`,
      });
      done += result.sent;
    } catch {
      failed += 1;
    }
  }
  return { done, failed };
}

export const roomDailyListJob: WorkspaceJob = {
  queue: QUEUE,
  cron: "30 6 * * *",
  run: runDailyList,
};
