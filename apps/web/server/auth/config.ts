import { demoModeEnabled, type Env } from "@/lib/demo/flag";

/**
 * Whether this deployment signs people in for real (D-04): an explicit opt-in,
 * `AUTH_PROVIDER=supabase`, plus the Supabase Auth URL and publishable key and the platform
 * database (memberships, rate limits). Never in demo mode: there the role switcher replaces
 * sign-in, and `lib/demo/safety.ts` refuses to start when `AUTH_PROVIDER` is set at all.
 */
export function realAuthEnabled(env: Env = process.env): boolean {
  const set = (name: string) => (env[name] ?? "").trim() !== "";
  return (
    (env.AUTH_PROVIDER ?? "").trim() === "supabase" &&
    !demoModeEnabled(env) &&
    set("SUPABASE_URL") &&
    set("SUPABASE_PUBLISHABLE_KEY") &&
    set("DATABASE_URL_PLATFORM")
  );
}

/**
 * Roles that must have two-factor sign-in before they can use the app (per-role enforcement
 * flag, D-04). Off by default; later deliverables switch it on for their roles (D-48 owners and
 * admins, D-78 privileged workspace roles, D-85 diocesan roles). Comma-separated role keys in
 * `AUTH_2FA_REQUIRED_ROLES`, e.g. `owner,admin,hr_handler`.
 */
export function twoFactorRequiredRoles(env: Env = process.env): ReadonlySet<string> {
  return new Set(
    (env.AUTH_2FA_REQUIRED_ROLES ?? "")
      .split(",")
      .map((r) => r.trim())
      .filter((r) => r !== ""),
  );
}
