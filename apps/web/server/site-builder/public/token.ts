import { createHash, createHmac, randomBytes } from "node:crypto";

/** A draft preview token: 128 random bits as 22 base64url characters. It lives only in the URL. */
export const newDraftToken = (): string => randomBytes(16).toString("base64url");

export const isDraftToken = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{22}$/.test(value);

/** What the database stores: the token itself is never stored. */
export const hashDraftToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

/** UTC day, `YYYY-MM-DD`: the quota period and the salt rotation period. */
export const utcDay = (now: Date): string => now.toISOString().slice(0, 10);

/**
 * The hash of a visitor's address with a salt that changes every UTC day (HMAC of the day with the
 * server secret): counts per day work, linking a visitor across days does not, the address itself
 * is never stored or logged.
 */
export function hashIp(ip: string, secret: string, day: string): string {
  const salt = createHmac("sha256", secret).update(`ip-salt|${day}`).digest();
  return createHmac("sha256", salt).update(ip).digest("hex").slice(0, 32);
}
