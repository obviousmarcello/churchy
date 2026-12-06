import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Membership } from "@churchy/contracts";
import type { Actor } from "@churchy/policy";
import { demoDirectory } from "@/server/data-adapters";
import { createEvent, deleteEvent, setEventStatus, updateEvent } from "./content-actions";
import { resetPolicyAuditSink, setPolicyAuditSink, type PolicyAuditEvent } from "./policy";
import { actorFromIdentity, resetActorResolver, setActorResolver } from "./session";

/*
 * One Események section (owner decision 2026-12-06): the website event actions that the merged
 * editor posts public events to. Publishing to the website stays the website permission, enforced
 * here on the server and not only by the editor hiding the *Nyilvános* option.
 */

// The module gate reads the plans through `server/platform-db` (server-only, not loadable here).
vi.mock("server-only", () => ({}));

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
  }),
  headers: async () => new Headers(),
}));

const TENANT = demoDirectory().defaultTenantId;

let audit: PolicyAuditEvent[] = [];
beforeEach(() => {
  audit = [];
  setPolicyAuditSink((e) => audit.push(e));
});
afterEach(() => {
  resetActorResolver();
  resetPolicyAuditSink();
  jar.clear();
});

/** A member with no website role and one workspace role (`wsRoles`). */
function workspaceOnly(wsRole: Membership["wsRoles"][number]): Actor {
  const membership: Membership = {
    tenantId: TENANT,
    userId: `user-${wsRole}`,
    role: null,
    groupIds: [],
    wsRoles: [wsRole],
    teamIds: [],
    roomIds: [],
    hrCategoryIds: [],
    active: true,
    invitedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  return actorFromIdentity({
    kind: "tenant",
    tenantId: TENANT,
    userId: membership.userId,
    personId: `person-${wsRole}`,
    membership,
    teamMembers: [],
    directReportPersonIds: [],
    hrCategories: [],
  });
}

const publicEvent = () => {
  const form = new FormData();
  form.set("title", "Nyílt nap");
  form.set("visibility", "public");
  form.set("startsAt", "2030-03-20T18:00");
  return form;
};

describe("website event actions (visibility public)", () => {
  for (const role of ["leader", "musicLeader", "employee", "volunteer"] as const) {
    it(`a ${role} without the website permission is refused, whatever the form says`, async () => {
      setActorResolver(() => workspaceOnly(role));
      const idle = { status: "idle" } as const;
      expect(await createEvent(idle, publicEvent())).toEqual({ ok: false, status: 403 });
      expect(await updateEvent("e1", idle, publicEvent())).toEqual({ ok: false, status: 403 });
      expect(await setEventStatus("e1", "published")).toEqual({ ok: false, status: 403 });
      expect(await deleteEvent("e1")).toEqual({ ok: false, status: 403 });
      expect(audit.every((e) => e.type === "policy.denied")).toBe(true);
      expect(audit).toHaveLength(4);
    });
  }

  it("a visitor is refused too", async () => {
    expect(await createEvent({ status: "idle" }, publicEvent())).toMatchObject({ ok: false });
  });
});
