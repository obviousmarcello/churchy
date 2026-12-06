import { describe, expect, it } from "vitest";
import { can } from "./policy";
import { OTHER_TENANT, TENANT, websiteActor, workspaceActor } from "./policy.fixtures";

/*
 * One Események section for public and internal events (owner decision 2026-12-06). The UI is
 * merged; the policy is not: publishing to the website is the website permission (`event.*`),
 * internal events are the workspace's (`music.event.manage`, `calendarEvent.create`). The merged
 * editor offers *Nyilvános* with `event.create` / `event.edit` and the server actions check the
 * same actions, so these are the rules both rely on.
 */

const tenant = { tenantId: TENANT };

describe("publishing an event to the website (visibility public)", () => {
  it.each(["owner", "admin", "editor", "office"] as const)(
    "%s may create, edit, publish and delete website events",
    (role) => {
      const actor = websiteActor(role);
      for (const action of [
        "event.create",
        "event.edit",
        "event.publish",
        "event.delete",
      ] as const) {
        expect(can(actor, action, tenant), `${role} ${action}`).toBe(true);
      }
    },
  );

  it.each(["leader", "employee", "volunteer", "teamLeader", "musicLeader", "roomManager"] as const)(
    "workspace role %s alone has no website event permission",
    (role) => {
      const actor = workspaceActor(role);
      for (const action of [
        "event.create",
        "event.edit",
        "event.publish",
        "event.delete",
      ] as const) {
        expect(can(actor, action, tenant), `${role} ${action}`).toBe(false);
      }
    },
  );

  it("an actor of another church may not publish here", () => {
    const actor = websiteActor("owner");
    expect(can(actor, "event.create", { tenantId: OTHER_TENANT })).toBe(false);
  });
});

describe("internal events (the other visibilities)", () => {
  it("the music event right does not grant the website right", () => {
    const musicLeader = workspaceActor("musicLeader");
    expect(can(musicLeader, "music.event.manage", tenant)).toBe(true);
    expect(can(musicLeader, "event.create", tenant)).toBe(false);
    expect(can(musicLeader, "event.publish", tenant)).toBe(false);
  });

  it("a website editor with no workspace role has no internal (staff or team) event right", () => {
    const editor = websiteActor("editor");
    expect(can(editor, "music.event.manage", tenant)).toBe(false);
    expect(can(editor, "calendarEvent.create", { tenantId: TENANT, visibility: "staff" })).toBe(
      false,
    );
  });

  it("the church leader may do both, through the two policy families", () => {
    const actor = workspaceActor("leader", { websiteRoles: ["owner"] });
    expect(can(actor, "music.event.manage", tenant)).toBe(true);
    expect(can(actor, "event.create", tenant)).toBe(true);
    expect(can(actor, "calendarEvent.create", { tenantId: TENANT, visibility: "public" })).toBe(
      true,
    );
  });

  it("every workspace role may keep a private event, none of them may publish one", () => {
    for (const role of ["employee", "volunteer", "teamLeader"] as const) {
      const actor = workspaceActor(role);
      expect(can(actor, "calendarEvent.create", { tenantId: TENANT, visibility: "private" })).toBe(
        true,
      );
      expect(can(actor, "calendarEvent.create", { tenantId: TENANT, visibility: "public" })).toBe(
        false,
      );
    }
  });
});
