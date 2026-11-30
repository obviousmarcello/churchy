import breachedList from "./breached-passwords.json";

/**
 * Password rules (D-04, SDD §13). Supabase Auth stores and hashes the password (bcrypt); the app
 * decides what it accepts before handing it over, so these checks run on every password that is
 * set (sign-up, reset, change), never on sign-in.
 *
 * - 10–128 characters (counted in code points, so accented letters count once). Magic links are
 *   the default sign-in for most people, so the password path can ask for a little more.
 * - Not on the offline list of commonly used / breached passwords (`breached-passwords.json`,
 *   from the NCSC top 100 000; see its LICENSE file), compared case-insensitively.
 * - Not the person's e-mail address or its local part.
 */

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export type PasswordProblem = "too_short" | "too_long" | "breached" | "matches_email";

const BREACHED: ReadonlySet<string> = new Set(breachedList as readonly string[]);

const length = (value: string): number => [...value].length;

/** Whether the password is on the offline breached-password list (case-insensitive). */
export function isBreachedPassword(password: string): boolean {
  return BREACHED.has(password.toLowerCase());
}

/** The first rule the password breaks, or `null` when it is acceptable. */
export function checkPassword(password: string, email?: string | null): PasswordProblem | null {
  const n = length(password);
  if (n < PASSWORD_MIN_LENGTH) return "too_short";
  if (n > PASSWORD_MAX_LENGTH) return "too_long";
  const lower = password.toLowerCase();
  if (email) {
    const address = email.trim().toLowerCase();
    const local = address.split("@")[0] ?? "";
    if (lower === address || (local.length > 0 && lower === local)) return "matches_email";
  }
  if (BREACHED.has(lower)) return "breached";
  return null;
}
