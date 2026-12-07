import { beforeEach, describe, expect, it, vi } from "vitest";
import { can } from "@churchy/policy";

vi.mock("server-only", () => ({}));

const OPERATOR = "11111111-1111-4111-8111-111111111111";
const OWNER = "22222222-2222-4222-8222-222222222222";
const VOLUNTEER = "33333333-3333-4333-8333-333333333333";
const STRANGER = "44444444-4444-4444-8444-444444444444";
const TENANT = "99999999-9999-4999-8999-999999999999";

const db = vi.hoisted(() => ({ enabled: true }));
vi.mock("@/server/platform-db", () => ({
  platformDbEnabled: () => db.enabled,
  isPlatformOperator: async (id: string) => id === OPERATOR,
  getActiveMembership: async (id: string) => {
    const base = {
      tenantId: TENANT,
      userId: id,
      groupIds: [],
      teamIds: [],
      roomIds: [],
      hrCategoryIds: [],
    };
    if (id === OWNER) return { ...base, role: "owner", wsRoles: [] };
    if (id === VOLUNTEER) return { ...base, role: null, wsRoles: ["volunteer"] };
    return null;
  },
}));

vi.mock("@/server/supabase-auth", () => ({ getSupabaseSession: vi.fn() }));

import { getSupabaseSession } from "@/server/supabase-auth";
import { accountForSupabaseUser, getActor, resolveSessionActor } from "./session";

const session = (userId: string, level: "aal1" | "aal2" = "aal2") => ({
  userId,
  email: null,
  level,
});

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "0");
  vi.stubEnv("SUPABASE_URL", "https://project.example.test");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "pk");
  db.enabled = true;
  vi.mocked(getSupabaseSession).mockReset();
});

describe("actor of a real (Supabase) session", () => {
  it("is anonymous without a session", async () => {
    expect(await resolveSessionActor(null)).toEqual({ kind: "anonymous" });
  });

  it("is a platform actor for an operator with a second factor", async () => {
    expect(await resolveSessionActor(session(OPERATOR))).toEqual({
      kind: "platform",
      userId: OPERATOR,
    });
  });

  it("withholds the operator until the TOTP step is passed", async () => {
    expect(await resolveSessionActor(session(OPERATOR, "aal1"))).toEqual({ kind: "anonymous" });
  });

  it("is the tenant actor of the active membership, decided by can()", async () => {
    const actor = await resolveSessionActor(session(OWNER));
    expect(actor).toMatchObject({ kind: "tenant", tenantId: TENANT, userId: OWNER });
    expect(can(actor, "news.create", { tenantId: TENANT })).toBe(true);
    expect(can(actor, "news.create", { tenantId: "other" })).toBe(false);
  });

  it("requires TOTP for owners and admins, not for volunteers", async () => {
    expect((await accountForSupabaseUser(OWNER))?.mfaRequired).toBe(true);
    expect((await accountForSupabaseUser(VOLUNTEER))?.mfaRequired).toBe(false);
    expect(await resolveSessionActor(session(OWNER, "aal1"))).toEqual({ kind: "anonymous" });
    expect(await resolveSessionActor(session(VOLUNTEER, "aal1"))).toMatchObject({
      kind: "tenant",
    });
  });

  it("is anonymous for a signed-in user with no account here", async () => {
    expect(await resolveSessionActor(session(STRANGER))).toEqual({ kind: "anonymous" });
  });

  it("is anonymous when the platform database is not configured", async () => {
    db.enabled = false;
    expect(await resolveSessionActor(session(OPERATOR))).toEqual({ kind: "anonymous" });
  });
});

describe("default resolver", () => {
  it("resolves the verified session of the request", async () => {
    vi.mocked(getSupabaseSession).mockResolvedValue(session(OPERATOR));
    expect(await getActor()).toEqual({ kind: "platform", userId: OPERATOR });
  });
});
