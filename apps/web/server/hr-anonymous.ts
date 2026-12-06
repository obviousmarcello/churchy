/**
 * Cookies of the anonymous complaint flow (D-74 AC3, SDD §25.4). Both are `httpOnly`, `sameSite:
 * strict` and scoped to the HR paths; neither identifies a person (the ticket has no requester).
 */

/** Carries a fresh ticket's one-time access code to the confirmation screen (10 minutes). */
export const ANONYMOUS_CODE_COOKIE = "churchy_hr_anon_new";
/** Keeps the code holder "signed in" to one thread after a successful lookup (30 minutes). */
export const ANONYMOUS_THREAD_COOKIE = "churchy_hr_anon";

export const ANONYMOUS_THREAD_MINUTES = 30;

/** `reference|code` as the cookies store it. */
export function packCredentials(reference: string, code: string): string {
  return `${reference}|${code}`;
}

export function unpackCredentials(
  value: string | undefined,
): { reference: string; code: string } | null {
  if (value === undefined) return null;
  const [reference, code] = value.split("|");
  return reference && code ? { reference, code } : null;
}
