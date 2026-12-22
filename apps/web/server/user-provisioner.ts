import "server-only";

import { createClient } from "@supabase/supabase-js";
import { demoModeEnabled, type Env } from "@/lib/demo/flag";
import { appOrigin } from "@/server/supabase-auth";

/**
 * Creates the Supabase Auth identity of a person invited to a church (D-04, SDD §10): the
 * `members.invite` call of the DB adapter needs one for an e-mail address that has no account yet.
 * `auth.users` belongs to Supabase, so this goes through its admin API with the secret key
 * (`SUPABASE_SECRET_KEY`, server only, never in a demo deployment, never sent to the browser).
 * Supabase sends the invitation e-mail. Its link points at the app's sign-in page (`/belepes`):
 * the invited person asks for a magic link there, like everyone else. Migration 0032's trigger
 * creates the `profiles` row. Accounts come from invitations only: self-signup stays disabled in
 * the Supabase project (docs/runbooks/real-sign-in.md).
 *
 * Errors never carry the e-mail address or the name (no personal data in logs).
 */

/** Structurally the `UserProvisioner` of the DB adapters (not importable here, D-90). */
export type UserProvisioner = (input: {
  email: string;
  name: string;
}) => Promise<{ userId: string }>;

/** Whether invitations can create accounts: real mode with the project URL and the secret key. */
export function userProvisioningConfigured(env: Env = process.env): boolean {
  return (
    !demoModeEnabled(env) &&
    (env.SUPABASE_URL ?? "").trim() !== "" &&
    (env.SUPABASE_SECRET_KEY ?? "").trim() !== ""
  );
}

/** The sign-in page the invitation leads to; without a request (and `APP_URL`) Supabase's Site URL. */
async function signInUrl(env: Env): Promise<string | undefined> {
  try {
    return `${await appOrigin(env)}/belepes`;
  } catch {
    return undefined;
  }
}

/** The provisioner for this deployment, or `undefined` when it is not configured (demo, local). */
export function createUserProvisioner(env: Env = process.env): UserProvisioner | undefined {
  if (!userProvisioningConfigured(env)) return undefined;
  const client = createClient(env.SUPABASE_URL as string, env.SUPABASE_SECRET_KEY as string, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  return async ({ email, name }) => {
    const redirectTo = await signInUrl(env);
    const { data, error } = await client.auth.admin.inviteUserByEmail(email, {
      data: { name },
      ...(redirectTo === undefined ? {} : { redirectTo }),
    });
    if (error !== null || data.user === null) {
      throw new Error(
        `Supabase Auth invitation failed (${error?.code ?? error?.status ?? "no user"})`,
      );
    }
    return { userId: data.user.id };
  };
}
