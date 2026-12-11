/**
 * One-tap answer links of duty requests (D-67 AC2, SDD §24.4): a volunteer accepts or declines
 * from the email without signing in.
 *
 * A token is `base64url(payload).base64url(mac)`:
 *
 * - payload `1.<a|d>.<expiry, base36 seconds>.<tenantId>.<assignmentId>` — one purpose (accept OR
 *   decline) for one assignment, so a link cannot be turned into any other action;
 * - mac HMAC-SHA256 over a domain-separated payload with a server secret, compared in constant
 *   time. A changed byte anywhere fails verification;
 * - 14 days of validity from signing; the expiry is inside the signed payload.
 *
 * Single use is NOT stored in the token: the caller claims `oneTapMarkerKey(token)` through
 * `jobMarkers` (only a hash of the mac is stored, never the token) and the assignment itself is
 * left `requested` → answered exactly once (the row-locked `respond` returns CONFLICT otherwise).
 *
 * Pure: no I/O, `now` and the secret are arguments. The secret comes from `ROTA_LINK_SECRET`
 * (`oneTapSecret`); without it nothing is signed or accepted (fail closed). Demo mode has no real
 * secret by design (its deployment holds no credentials): it derives a fixed, clearly demo-only
 * one, which is worthless anywhere else because a demo deployment mails nobody.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type OneTapAction = "accept" | "decline";

export const ONE_TAP_VERSION = "1";
/** Validity of a link (AC2). */
export const ONE_TAP_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** The route that answers a link (`app/valasz/[token]`). */
export const ONE_TAP_PATH = "/valasz";

const MIN_SECRET_LENGTH = 32;
const DOMAIN = "churchy.one-tap.v1\n";
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ACTION_CODE: Record<OneTapAction, string> = { accept: "a", decline: "d" };

export type OneTapClaims = { action: OneTapAction; tenantId: string; assignmentId: string };

export type OneTapVerdict =
  | ({ ok: true; expiresAt: string } & OneTapClaims)
  | { ok: false; reason: "malformed" | "signature" | "expired" };

const b64 = (value: Buffer | string): string => Buffer.from(value).toString("base64url");

const macOf = (secret: string, payload: string): Buffer =>
  createHmac("sha256", secret)
    .update(DOMAIN + payload)
    .digest();

/** Signs a link token valid for 14 days from `now`. Throws on a weak secret or odd ids. */
export function signOneTapToken(input: OneTapClaims & { secret: string; now: Date }): string {
  if (input.secret.length < MIN_SECRET_LENGTH) throw new Error("The one-tap secret is too short");
  if (!ID.test(input.tenantId) || !ID.test(input.assignmentId)) {
    throw new Error("Ids of a one-tap token must be short url-safe strings");
  }
  const expires = Math.floor((input.now.getTime() + ONE_TAP_TTL_MS) / 1000).toString(36);
  const payload = [
    ONE_TAP_VERSION,
    ACTION_CODE[input.action],
    expires,
    input.tenantId,
    input.assignmentId,
  ].join(".");
  return `${b64(payload)}.${b64(macOf(input.secret, payload))}`;
}

/** Checks signature, purpose and expiry; never throws on hostile input. */
export function verifyOneTapToken(input: {
  token: string;
  secret: string;
  now: Date;
}): OneTapVerdict {
  const malformed: OneTapVerdict = { ok: false, reason: "malformed" };
  if (input.token.length > 400 || input.secret.length < MIN_SECRET_LENGTH) return malformed;
  const parts = input.token.split(".");
  if (parts.length !== 2) return malformed;
  const [payloadPart, macPart] = parts as [string, string];
  let payload: string;
  let mac: Buffer;
  try {
    payload = Buffer.from(payloadPart, "base64url").toString("utf8");
    mac = Buffer.from(macPart, "base64url");
  } catch {
    return malformed;
  }
  // Re-encoding must give the same text, so a token has exactly one spelling.
  if (b64(payload) !== payloadPart) return malformed;

  const expected = macOf(input.secret, payload);
  if (mac.length !== expected.length || !timingSafeEqual(mac, expected)) {
    return { ok: false, reason: "signature" };
  }

  const fields = payload.split(".");
  if (fields.length !== 5) return malformed;
  const [version, code, expires, tenantId, assignmentId] = fields as [
    string,
    string,
    string,
    string,
    string,
  ];
  const action = (Object.keys(ACTION_CODE) as OneTapAction[]).find((a) => ACTION_CODE[a] === code);
  const expiresSeconds = Number.parseInt(expires, 36);
  if (
    version !== ONE_TAP_VERSION ||
    action === undefined ||
    !Number.isFinite(expiresSeconds) ||
    !ID.test(tenantId) ||
    !ID.test(assignmentId)
  ) {
    return malformed;
  }
  if (input.now.getTime() >= expiresSeconds * 1000) return { ok: false, reason: "expired" };
  return {
    ok: true,
    action,
    tenantId,
    assignmentId,
    expiresAt: new Date(expiresSeconds * 1000).toISOString(),
  };
}

/** App path of a link (what goes into the message `params`; the template makes it absolute). */
export const oneTapPath = (token: string): string => `${ONE_TAP_PATH}/${token}`;

/**
 * `jobMarkers` key that makes a link single-use: a hash of the mac, so the token itself (a bearer
 * credential) is never stored. Namespaced like every marker: `<queue>:<entity id>:<variant>`.
 */
export function oneTapMarkerKey(token: string): string {
  const [, mac = ""] = token.split(".");
  const digest = createHash("sha256").update(mac).digest("hex").slice(0, 32);
  const [payloadPart = ""] = token.split(".");
  let assignmentId = "x";
  try {
    assignmentId = Buffer.from(payloadPart, "base64url").toString("utf8").split(".")[4] ?? "x";
  } catch {
    // keep the placeholder; verification has already rejected such a token
  }
  return `one-tap:${assignmentId}:${digest}`;
}

/** The demo-only secret (see the module comment). Not a credential: it is public in the repo. */
const DEMO_SECRET = "churchy-demo-one-tap-links--not-a-secret--demo-mode-only";

/**
 * The signing secret, or `null` when links cannot be made or accepted (fail closed): the
 * `ROTA_LINK_SECRET` variable (≥ 32 characters, e.g. `openssl rand -base64 32`); in demo mode
 * without it, the fixed demo secret. `ROTA_LINK_SECRET` is not a credential category of the demo
 * safety check, so setting it never stops a demo from starting.
 */
export function oneTapSecret(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | null {
  const configured = env["ROTA_LINK_SECRET"]?.trim() ?? "";
  if (configured.length >= MIN_SECRET_LENGTH) return configured;
  if (configured === "" && (env["DEMO_MODE"] ?? "").trim() === "1") return DEMO_SECRET;
  return null;
}
