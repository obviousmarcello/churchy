import { randomBytes, randomInt, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

/**
 * Two-factor recovery codes (D-04). Supabase Auth MFA has no recovery codes, so the app issues
 * them: 10 single-use codes shown once at enrolment (*„Mentsd el a helyreállító kódokat”*).
 *
 * - Format `XXXX-XXXX-XXXX`: 12 characters from a 30-letter alphabet without look-alikes
 *   (no 0/O, 1/I/L, U), i.e. ~59 bits each. Input is normalized: case, spaces and dashes ignored.
 * - Only a salted scrypt hash is stored (`auth_recovery_codes`), so a database dump does not reveal
 *   them; each verification costs ~10 scrypt runs at most and is rate-limited by the caller.
 */

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

export const RECOVERY_CODE_COUNT = 10;
/** 30 characters without look-alikes (no 0/O, 1/I/L, U). */
const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
const CODE_LENGTH = 12;
const SCRYPT = { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;
const KEY_LENGTH = 32;

/** Upper-case, without spaces/dashes; `null` when it cannot be a recovery code. */
export function normalizeRecoveryCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, "").toUpperCase();
  if (code.length !== CODE_LENGTH) return null;
  for (const ch of code) if (!ALPHABET.includes(ch)) return null;
  return code;
}

/** `ABCDEFGHJKMN` → `ABCD-EFGH-JKMN` (how codes are shown). */
export function formatRecoveryCode(code: string): string {
  return code.match(/.{1,4}/g)!.join("-");
}

/** Fresh recovery codes, formatted for display. */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => {
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
    return formatRecoveryCode(code);
  });
}

/** `scrypt$<salt>$<hash>` (base64url) of a code; the input may be formatted. */
export async function hashRecoveryCode(input: string): Promise<string> {
  const code = normalizeRecoveryCode(input);
  if (code === null) throw new Error("not a recovery code");
  const salt = randomBytes(16);
  const hash = await scrypt(code, salt, KEY_LENGTH, SCRYPT);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

/** Whether `input` is the code behind `stored` (constant-time comparison). */
export async function verifyRecoveryCode(input: string, stored: string): Promise<boolean> {
  const code = normalizeRecoveryCode(input);
  const [scheme, saltPart, hashPart] = stored.split("$");
  if (code === null || scheme !== "scrypt" || !saltPart || !hashPart) return false;
  const expected = Buffer.from(hashPart, "base64url");
  if (expected.length !== KEY_LENGTH) return false;
  const actual = await scrypt(code, Buffer.from(saltPart, "base64url"), KEY_LENGTH, SCRYPT);
  return timingSafeEqual(actual, expected);
}

/**
 * The index of the stored hash that `input` matches, or -1. Checks every hash (no early exit), so
 * the time taken does not reveal which code matched.
 */
export async function findRecoveryCode(
  input: string,
  storedHashes: readonly string[],
): Promise<number> {
  if (normalizeRecoveryCode(input) === null) return -1;
  const results = await Promise.all(storedHashes.map((h) => verifyRecoveryCode(input, h)));
  return results.indexOf(true);
}
