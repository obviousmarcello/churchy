/**
 * Offline plans (D-69 AC3) — constants and pure helpers shared by the page, the client manager and
 * (as plain strings, see `app/munkater/sw.js/route.ts`) the service worker.
 *
 * Cache design: one Cache Storage cache per saved plan, named `PLAN_CACHE_PREFIX + planId`. It holds
 * - the read-only offline view (`offlineViewPath`) and its JSON (`offlineDataPath`),
 * - the build assets of that page (`/_next/static/...`),
 * - the attachments under the stable path `offlineFilePath` (the signed download URL is only used
 *   once, to fetch the bytes; it expires after minutes, so it is never stored),
 * - a metadata entry (`offlineMetaPath`): title, version, saved time, size, files.
 * Only the signed-in user's own authorised view is ever cached; HR and other modules never are.
 */

export const PLAN_CACHE_PREFIX = "churchy-offline-plan:";
/** Total size of all saved plans above which the warning shows (D-69 AC3). */
export const OFFLINE_WARN_BYTES = 200 * 1024 * 1024;

export const SW_URL = "/munkater/sw.js";
export const SW_SCOPE = "/munkater/";

export const planCacheName = (planId: string) => `${PLAN_CACHE_PREFIX}${planId}`;
export const offlineViewPath = (planId: string) => `/munkater/liturgia/${planId}/offline`;
export const offlineDataPath = (planId: string) => `/munkater/liturgia/${planId}/offline/data`;
export const offlineMetaPath = (planId: string) => `/munkater/offline-meta/${planId}`;
export const offlineFilePath = (planId: string, attachmentId: string) =>
  `/munkater/offline-files/${planId}/${attachmentId}`;

/** An attachment as the offline save needs it (`getOfflineAttachmentUrls`). */
export interface OfflineAttachmentRef {
  id: string;
  label: string;
  kind: string;
  /** Short-lived download URL (about 5 minutes); fetched once by the service worker. */
  url: string;
  /** Stable same-origin path the saved copy is served from. */
  path: string;
}

/** What the server says about a saved plan; `updatedAt` is the plan's version. */
export interface OfflinePlanData {
  planId: string;
  title: string;
  updatedAt: string;
  status: string;
  /** Person the data was prepared for: a saved plan of another user is dropped. */
  ownerPersonId: string;
  items: {
    id: string;
    position: number;
    type: string;
    title: string;
    keyOverride: string | null;
    songId: string | null;
    verses: string | null;
    durationS: number | null;
    notes: string | null;
    responsiblePersonId: string | null;
    attachmentIds: string[];
  }[];
}

export interface OfflinePlanMeta {
  planId: string;
  title: string;
  updatedAt: string;
  ownerPersonId: string;
  savedAt: string;
  bytes: number;
  /** Attachments that could not be saved (label only). */
  failed: string[];
  files: { id: string; label: string; bytes: number }[];
}

export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1)
    return `${new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 1 }).format(mb)} MB`;
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${new Intl.NumberFormat("hu-HU").format(kb)} KB`;
}
