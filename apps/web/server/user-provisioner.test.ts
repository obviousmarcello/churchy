import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const invite = vi.fn();
const createClient = vi.fn((..._args: unknown[]) => ({
  auth: { admin: { inviteUserByEmail: invite } },
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: (...a: unknown[]) => createClient(...a) }));
vi.mock("@/server/supabase-auth", () => ({
  appOrigin: async (env: Record<string, string | undefined>) => env.APP_URL ?? "https://app.test",
}));

import { createUserProvisioner, userProvisioningConfigured } from "./user-provisioner";

const env = {
  SUPABASE_URL: "https://proj.supabase.test",
  SUPABASE_SECRET_KEY: "sb_secret_x",
  APP_URL: "https://golgota.churchy.test",
};

beforeEach(() => {
  invite.mockReset();
  createClient.mockClear();
});

describe("user provisioner", () => {
  it("is off without the project URL or the secret key, and in demo mode", () => {
    expect(userProvisioningConfigured({})).toBe(false);
    expect(userProvisioningConfigured({ SUPABASE_URL: env.SUPABASE_URL })).toBe(false);
    expect(userProvisioningConfigured({ ...env, DEMO_MODE: "1" })).toBe(false);
    expect(createUserProvisioner({})).toBeUndefined();
    expect(userProvisioningConfigured(env)).toBe(true);
  });

  it("invites by e-mail with the name and the sign-in page, and returns the user id", async () => {
    invite.mockResolvedValue({ data: { user: { id: "u-1" } }, error: null });
    const provision = createUserProvisioner(env)!;
    expect(await provision({ email: "a@example.test", name: "Teszt Elek" })).toEqual({
      userId: "u-1",
    });
    expect(createClient).toHaveBeenCalledWith(
      env.SUPABASE_URL,
      env.SUPABASE_SECRET_KEY,
      expect.objectContaining({ auth: expect.objectContaining({ persistSession: false }) }),
    );
    expect(invite).toHaveBeenCalledWith("a@example.test", {
      data: { name: "Teszt Elek" },
      redirectTo: "https://golgota.churchy.test/belepes",
    });
  });

  it("fails without echoing the address or the name", async () => {
    invite.mockResolvedValue({
      data: { user: null },
      error: { code: "email_exists", status: 422 },
    });
    const provision = createUserProvisioner(env)!;
    const error = await provision({ email: "a@example.test", name: "Teszt Elek" }).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(String(error.message)).toContain("email_exists");
    expect(String(error.message)).not.toMatch(/example\.test|Teszt/);
  });
});
