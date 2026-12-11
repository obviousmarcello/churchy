import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { demoModeEnabled } from "@/lib/demo/flag";
import { mintTenantToken } from "@/server/music/tenant-token";

/**
 * Storage port of the workspace attachments (D-65, SDD §24.5, §4.2): the files of songs, plans and
 * plan items. A file is private: it is only ever handed to a browser through a **signed URL that
 * expires after 5 minutes**, issued by `/munkater/csatolmany/<id>` after `can()` passed. Nothing
 * here knows who may see a file.
 *
 * Keys are `t/<tenant_id>/ws/attachments/<uuid>` (`attachmentKey()`); every call checks that the key
 * lies inside the given tenant's prefix, so a caller can never reach another tenant's file.
 *
 * Implementations:
 * - `SupabaseAttachmentStorage` (live): private bucket `ws-attachments` (migration 0043) through
 *   Supabase Storage with a server-minted, tenant-scoped JWT (role `churchy_attachments`), like the
 *   site-media sink. Env: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWT_SECRET`
 *   (optional `ATTACHMENTS_BUCKET`, default `ws-attachments`).
 * - `MemoryAttachmentStorage` (demo only, `DEMO_MODE=1`): bytes in process memory; signed URLs are
 *   HMAC-signed local links served by `/munkater/csatolmany/helyi/<token>`.
 * - Otherwise `getAttachmentStorage()` throws `StorageNotConfiguredError` (fail closed).
 */

/** Signed download URLs expire after this many seconds (D-65 AC4). */
export const ATTACHMENT_URL_SECONDS = 300;
/** Largest upload. Keep in sync with the bucket limit of migration 0043 (25 MB). */
export const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;

export const ATTACHMENTS_BUCKET = "ws-attachments";
/** Postgres role of the Storage token (migration 0043). */
export const ATTACHMENTS_DB_ROLE = "churchy_attachments";
/** `sub` of the Storage token when no signed-in user applies (background work); never a real person. */
const STORAGE_JOB_USER_ID = "00000000-0000-4000-8000-00000000000c";

export class StorageNotConfiguredError extends Error {
  constructor() {
    super("attachments: file storage is not configured");
    this.name = "StorageNotConfiguredError";
  }
}

export interface PutOptions {
  contentType: string;
}

export interface SignedUrlOptions {
  /** Seconds, at most `ATTACHMENT_URL_SECONDS` (default). */
  expiresIn?: number;
  /** Ask the browser to save the file under this name instead of showing it. */
  downloadName?: string;
}

export interface AttachmentStorage {
  put(tenantId: string, key: string, bytes: Uint8Array, options: PutOptions): Promise<void>;
  /** The bytes, or `null` for a missing object. */
  get(tenantId: string, key: string): Promise<Uint8Array | null>;
  /** A URL that works for `expiresIn` seconds (default and maximum 5 minutes). */
  signedUrl(tenantId: string, key: string, options?: SignedUrlOptions): Promise<string | null>;
  /** Best-effort removal; never throws. */
  delete(tenantId: string, keys: readonly string[]): Promise<void>;
}

const KEY_PATTERN = /^t\/([^/]+)\/ws\/attachments\/([0-9a-f]{8}-[0-9a-f-]{27})$/;

/** `t/<tenant>/ws/attachments/<file id>`; `fileId` is a uuid. */
export function attachmentKey(tenantId: string, fileId: string): string {
  return `t/${tenantId}/ws/attachments/${fileId}`;
}

function checkedKey(tenantId: string, key: string): string {
  const match = KEY_PATTERN.exec(key);
  if (match === null || match[1] !== tenantId) {
    throw new Error("attachments: not a key of this tenant's attachments");
  }
  return key;
}

function seconds(options: SignedUrlOptions | undefined): number {
  return Math.min(
    Math.max(1, options?.expiresIn ?? ATTACHMENT_URL_SECONDS),
    ATTACHMENT_URL_SECONDS,
  );
}

// ---------------------------------------------------------------------------------------------
// Supabase Storage
// ---------------------------------------------------------------------------------------------

export interface SupabaseAttachmentEnv {
  readonly SUPABASE_URL?: string;
  readonly SUPABASE_PUBLISHABLE_KEY?: string;
  readonly SUPABASE_JWT_SECRET?: string;
  readonly ATTACHMENTS_BUCKET?: string;
}

export function attachmentStorageConfigured(
  env: SupabaseAttachmentEnv = process.env as SupabaseAttachmentEnv,
): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY && env.SUPABASE_JWT_SECRET);
}

export class SupabaseAttachmentStorage implements AttachmentStorage {
  constructor(
    private readonly userId: string | null,
    private readonly env: SupabaseAttachmentEnv = process.env as SupabaseAttachmentEnv,
  ) {}

  private bucket(tenantId: string) {
    const {
      SUPABASE_URL: url,
      SUPABASE_PUBLISHABLE_KEY: key,
      SUPABASE_JWT_SECRET: secret,
    } = this.env;
    if (!url || !key || !secret) throw new StorageNotConfiguredError();
    // A fresh short-lived token for every call; RLS of storage.objects (0043) scopes it to the tenant.
    const token = mintTenantToken({
      userId: this.userId ?? STORAGE_JOB_USER_ID,
      tenantId,
      role: ATTACHMENTS_DB_ROLE,
      secret,
    });
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    return client.storage.from(this.env.ATTACHMENTS_BUCKET || ATTACHMENTS_BUCKET);
  }

  async put(tenantId: string, key: string, bytes: Uint8Array, options: PutOptions) {
    const { error } = await this.bucket(tenantId).upload(checkedKey(tenantId, key), bytes, {
      contentType: options.contentType,
      upsert: false,
      cacheControl: "0",
    });
    // Never include the response body or the bytes in the error.
    if (error) throw new Error("attachments: upload failed");
  }

  async get(tenantId: string, key: string) {
    const { data, error } = await this.bucket(tenantId).download(checkedKey(tenantId, key));
    if (error || data === null) return null;
    return new Uint8Array(await data.arrayBuffer());
  }

  async signedUrl(tenantId: string, key: string, options?: SignedUrlOptions) {
    const { data, error } = await this.bucket(tenantId).createSignedUrl(
      checkedKey(tenantId, key),
      seconds(options),
      options?.downloadName ? { download: options.downloadName } : undefined,
    );
    return error || !data ? null : data.signedUrl;
  }

  async delete(tenantId: string, keys: readonly string[]) {
    if (keys.length === 0) return;
    try {
      await this.bucket(tenantId).remove(keys.map((k) => checkedKey(tenantId, k)));
    } catch {
      // best effort: an orphaned object is harmless, it is private and unreferenced
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Demo store
// ---------------------------------------------------------------------------------------------

/** Where the local signed links of the demo store are served (`app/munkater/csatolmany/helyi`). */
export const LOCAL_ATTACHMENT_PATH = "/munkater/csatolmany/helyi";

type Stored = { bytes: Uint8Array; contentType: string };
type DemoGlobals = { __attachmentStore?: Map<string, Stored>; __attachmentSecret?: Buffer };

function demoGlobals(): Required<DemoGlobals> {
  const g = globalThis as DemoGlobals;
  g.__attachmentStore ??= new Map();
  g.__attachmentSecret ??= randomBytes(32);
  return g as Required<DemoGlobals>;
}

const sign = (payload: string) =>
  createHmac("sha256", demoGlobals().__attachmentSecret).update(payload).digest("base64url");

export class MemoryAttachmentStorage implements AttachmentStorage {
  constructor(private readonly now: () => Date = () => new Date()) {}

  async put(tenantId: string, key: string, bytes: Uint8Array, options: PutOptions) {
    const store = demoGlobals().__attachmentStore;
    const k = checkedKey(tenantId, key);
    if (store.has(k)) throw new Error("attachments: object exists");
    store.set(k, { bytes: new Uint8Array(bytes), contentType: options.contentType });
  }

  async get(tenantId: string, key: string) {
    return demoGlobals().__attachmentStore.get(checkedKey(tenantId, key))?.bytes ?? null;
  }

  async signedUrl(tenantId: string, key: string, options?: SignedUrlOptions) {
    const k = checkedKey(tenantId, key);
    if (!demoGlobals().__attachmentStore.has(k)) return null;
    const payload = Buffer.from(
      JSON.stringify({
        k,
        exp: this.now().getTime() + seconds(options) * 1000,
        n: options?.downloadName ?? null,
      }),
    ).toString("base64url");
    return `${LOCAL_ATTACHMENT_PATH}/${payload}.${sign(payload)}`;
  }

  async delete(tenantId: string, keys: readonly string[]) {
    const store = demoGlobals().__attachmentStore;
    for (const key of keys) {
      try {
        store.delete(checkedKey(tenantId, key));
      } catch {
        // not a key of this tenant: ignore
      }
    }
  }
}

/**
 * Opens a local signed link of the demo store: the object, or `null` for a forged, expired or
 * unknown token (the route answers 404 for all of them). Never used outside demo mode.
 */
export function openLocalAttachment(
  token: string,
  now: Date = new Date(),
): { bytes: Uint8Array; contentType: string; downloadName: string | null } | null {
  if (!demoModeEnabled()) return null;
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  let claims: { k?: unknown; exp?: unknown; n?: unknown };
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof claims.k !== "string" || typeof claims.exp !== "number") return null;
  if (claims.exp <= now.getTime()) return null;
  const stored = demoGlobals().__attachmentStore.get(claims.k);
  if (stored === undefined) return null;
  return {
    bytes: stored.bytes,
    contentType: stored.contentType,
    downloadName: typeof claims.n === "string" ? claims.n : null,
  };
}

// ---------------------------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------------------------

/**
 * The storage of this deployment: Supabase when configured, the in-memory store in demo mode,
 * otherwise an error — never a silent fallback (staging and production fail closed).
 */
export function getAttachmentStorage(
  actorUserId: string | null,
  env: SupabaseAttachmentEnv & { APP_ENV?: string } = process.env as SupabaseAttachmentEnv,
): AttachmentStorage {
  if (attachmentStorageConfigured(env)) return new SupabaseAttachmentStorage(actorUserId, env);
  const appEnv = (env as { APP_ENV?: string }).APP_ENV;
  if (demoModeEnabled() && appEnv !== "staging" && appEnv !== "production") {
    return new MemoryAttachmentStorage();
  }
  throw new StorageNotConfiguredError();
}
