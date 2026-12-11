"use client";

import {
  OFFLINE_WARN_BYTES,
  PLAN_CACHE_PREFIX,
  SW_SCOPE,
  SW_URL,
  offlineDataPath,
  offlineMetaPath,
  offlineViewPath,
  planCacheName,
  type OfflineAttachmentRef,
  type OfflinePlanData,
  type OfflinePlanMeta,
} from "./shared";

/**
 * Browser side of the offline plans (D-69 AC3): talks to the workspace service worker
 * (`/munkater/sw.js`), which owns the downloads and the per-plan caches, and reads the saved
 * metadata straight from Cache Storage. Nothing here runs on public hosts.
 */

export function offlineSupported(): boolean {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator && "caches" in window;
}

async function worker(): Promise<ServiceWorker> {
  const registration =
    (await navigator.serviceWorker.getRegistration(SW_SCOPE)) ??
    (await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE }));
  await navigator.serviceWorker.ready;
  const active = registration.active ?? navigator.serviceWorker.controller;
  if (!active) throw new Error("no-service-worker");
  return active;
}

type Reply =
  | { type: "progress"; done: number; total: number }
  | { type: "done"; meta?: OfflinePlanMeta }
  | { type: "error" };

/** Sends a job to the service worker and resolves with its final `done` reply. */
async function send(
  message: Record<string, unknown>,
  onProgress?: (done: number, total: number) => void,
): Promise<Extract<Reply, { type: "done" }>> {
  const sw = await worker();
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (event: MessageEvent<Reply>) => {
      const reply = event.data;
      if (reply.type === "progress") onProgress?.(reply.done, reply.total);
      else if (reply.type === "done") resolve(reply);
      else reject(new Error("offline-save-failed"));
    };
    sw.postMessage(message, [channel.port2]);
  });
}

/** Saved plans on this device (metadata read from the caches, no service worker needed). */
export async function listOfflinePlans(): Promise<OfflinePlanMeta[]> {
  if (!offlineSupported()) return [];
  const names = (await caches.keys()).filter((n) => n.startsWith(PLAN_CACHE_PREFIX));
  const metas = await Promise.all(
    names.map(async (name) => {
      const cache = await caches.open(name);
      const hit = await cache.match(offlineMetaPath(name.slice(PLAN_CACHE_PREFIX.length)));
      return hit ? ((await hit.json()) as OfflinePlanMeta) : null;
    }),
  );
  return metas.filter((m): m is OfflinePlanMeta => m !== null);
}

export async function getOfflinePlan(planId: string): Promise<OfflinePlanMeta | null> {
  return (await listOfflinePlans()).find((m) => m.planId === planId) ?? null;
}

/** The saved JSON of a plan (for the reconnect comparison). */
export async function getSavedPlanData(planId: string): Promise<OfflinePlanData | null> {
  if (!offlineSupported() || !(await caches.has(planCacheName(planId)))) return null;
  const cache = await caches.open(planCacheName(planId));
  const hit = await cache.match(offlineDataPath(planId));
  return hit ? ((await hit.json()) as OfflinePlanData) : null;
}

/**
 * "Offline mentés" / refresh: the service worker downloads the plan's view, JSON, assets and the
 * given attachments (`files` come from the server action `getOfflineAttachmentUrls`, URLs live for
 * minutes, so call this right after fetching them).
 */
export async function saveOfflinePlan(
  planId: string,
  files: OfflineAttachmentRef[],
  onProgress?: (done: number, total: number) => void,
): Promise<OfflinePlanMeta> {
  const reply = await send(
    {
      type: "offline-plan:save",
      planId,
      viewPath: offlineViewPath(planId),
      dataPath: offlineDataPath(planId),
      files: files.map(({ id, label, url, path }) => ({ id, label, url, path })),
    },
    onProgress,
  );
  if (!reply.meta) throw new Error("offline-save-failed");
  return reply.meta;
}

export async function removeOfflinePlan(planId: string): Promise<void> {
  if (!offlineSupported()) return;
  await caches.delete(planCacheName(planId));
}

/**
 * Sign-out: removes every saved plan from this device. Fire and forget from a submit handler: the
 * service worker finishes the job even if the page navigates away, and the direct deletion covers
 * a device without an active worker.
 */
export function clearOfflinePlans(): void {
  if (!offlineSupported()) return;
  navigator.serviceWorker.controller?.postMessage({ type: "offline-plan:clear" });
  void caches
    .keys()
    .then((names) =>
      Promise.all(
        names.filter((n) => n.startsWith(PLAN_CACHE_PREFIX)).map((n) => caches.delete(n)),
      ),
    );
}

export interface StorageStatus {
  /** Sum of the saved plans (our own accounting, exact). */
  savedBytes: number;
  /** Browser-wide usage and quota of this origin, when the browser reports it. */
  usage: number | null;
  quota: number | null;
  /** Total of saved plans above 200 MB, or the device is nearly full. */
  warn: boolean;
}

export async function storageStatus(plans?: OfflinePlanMeta[]): Promise<StorageStatus> {
  const saved = (plans ?? (await listOfflinePlans())).reduce((sum, p) => sum + p.bytes, 0);
  let usage: number | null = null;
  let quota: number | null = null;
  try {
    const estimate = await navigator.storage?.estimate?.();
    usage = estimate?.usage ?? null;
    quota = estimate?.quota ?? null;
  } catch {
    // No estimate: the plans' own total decides.
  }
  const nearlyFull = usage !== null && quota !== null && quota > 0 && usage / quota > 0.9;
  return { savedBytes: saved, usage, quota, warn: saved >= OFFLINE_WARN_BYTES || nearlyFull };
}
