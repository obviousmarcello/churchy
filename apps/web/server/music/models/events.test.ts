// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { randomUUID } from "node:crypto";
import { ForbiddenError } from "@/server/music/errors";
import { openLocalMusic, type LocalMusic } from "@/server/music/testing/local-music";
import { createEvent, listEvents, setEventItems } from "./events";

let music: LocalMusic;
beforeEach(async () => {
  music = await openLocalMusic();
}, 60_000);
afterEach(() => music.close());

const input = (title: string, extra: Record<string, unknown> = {}) => ({
  title,
  startsAt: "2026-12-06T09:00:00.000Z",
  durationMinutes: 90,
  youtubeUrl: null,
  isPrivate: false,
  rrule: null,
  ...extra,
});

describe("music events against the local database", () => {
  it("creates an event that RLS stores under the church and lists it back", async () => {
    const event = await music.as("zenei", () => createEvent(input("Adventi próba")));
    const rows = await music.rows<{ title: string; created_by: string }>(
      `select title, created_by from events where id = $1 and tenant_id = $tenant`,
      [event.id],
    );
    expect(rows).toEqual([{ title: "Adventi próba", created_by: music.profileId("zenei") }]);
    const listed = await music.as("zenei", () => listEvents());
    expect(listed.map((e) => e.id)).toContain(event.id);
  });

  it("creates an event in the music calendar with the default duration and a slug", async () => {
    const event = await music.as("zenei", () =>
      createEvent({ title: "Vasárnapi próba", startsAt: "2026-11-29T17:00:00+01:00" }),
    );
    expect(event.durationMinutes).toBe(90);
    const [row] = await music.rows<Record<string, unknown>>(
      `select starts_at, ends_at, slug, visibility from events where id = $1 and tenant_id = $tenant`,
      [event.id],
    );
    expect(row).toMatchObject({ visibility: "staff" });
    expect(new Date(row!.starts_at as string).toISOString()).toBe("2026-11-29T16:00:00.000Z");
    expect(new Date(row!.ends_at as string).toISOString()).toBe("2026-11-29T17:30:00.000Z");
    expect(String(row!.slug)).toMatch(/^vasarnapi-proba-2026-11-29-[0-9a-f]{8}$/);
  });

  it("makes a series from a valid rrule and refuses an invalid one", async () => {
    const series = await music.as("zenei", () =>
      createEvent(input("Heti próba", { rrule: "FREQ=WEEKLY;BYDAY=SU" })),
    );
    expect(series.rrule).toBe("FREQ=WEEKLY;BYDAY=SU");
    await expect(
      music.as("zenei", () => createEvent(input("x", { rrule: "nonsense" }))),
    ).rejects.toThrow();
  });

  it("hides another user's private event from a member, not from an event admin", async () => {
    const hidden = await music.as("zenei", () =>
      createEvent(input("Vezetői megbeszélés", { isPrivate: true })),
    );
    const seenByMember = await music.as("onkentes", () => listEvents());
    expect(seenByMember.map((e) => e.id)).not.toContain(hidden.id);
    const seenByAdmin = await music.as("vezeto", () => listEvents());
    expect(seenByAdmin.map((e) => e.id)).toContain(hidden.id);
  });

  it("refuses event creation to a volunteer", async () => {
    await expect(
      music.as("onkentes", () => createEvent(input("Nem engedélyezett"))),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("keeps a church's events invisible to another church (RLS)", async () => {
    const other = await openLocalMusic();
    try {
      const event = await music.as("zenei", () => createEvent(input("Csak nálunk")));
      const theirs = await other.as("zenei", () => listEvents());
      expect(theirs.map((e) => e.id)).not.toContain(event.id);
    } finally {
      await other.close();
    }
  }, 60_000);
});

describe("saving event items (set_event_items)", () => {
  const text = (title: string) => ({ kind: "text" as const, key: randomUUID(), title });

  it("saves items, then reports a stale save as changed with the items that won", async () => {
    const event = await music.as("zenei", () => createEvent(input("Vasárnapi istentisztelet")));

    const first = await music.as("zenei", () =>
      setEventItems(event.id, { items: [text("Köszöntés")], baseSetlistId: null }),
    );
    expect(first).toMatchObject({ status: "saved", setlistId: expect.any(String) });

    // A second editor still based on "no items": nothing is saved, the winner comes back to merge.
    const stale = await music.as("vezeto", () =>
      setEventItems(event.id, { items: [text("Áldás")], baseSetlistId: null }),
    );
    expect(stale?.status).toBe("changed");
    expect(stale?.setlistId).toBe(first?.setlistId);
    expect(
      stale?.status === "changed" && stale.items.map((i) => i.kind === "text" && i.title),
    ).toEqual(["Köszöntés"]);

    // Based on the current setlist, the save goes through and the event gets a new setlist.
    const next = await music.as("vezeto", () =>
      setEventItems(event.id, {
        items: [text("Köszöntés"), text("Áldás")],
        baseSetlistId: first!.setlistId,
      }),
    );
    expect(next?.status).toBe("saved");
    expect(next?.setlistId).not.toBe(first?.setlistId);
  });

  it("returns null for an event that does not exist", async () => {
    const result = await music.as("zenei", () =>
      setEventItems(randomUUID(), { items: [text("Semmi")] }),
    );
    expect(result).toBeNull();
  });
});
