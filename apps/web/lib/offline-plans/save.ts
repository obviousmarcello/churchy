"use client";

import { getOfflineAttachmentUrls } from "@/server/worship/offline-actions";
import { saveOfflinePlan } from "./client";
import type { OfflinePlanMeta } from "./shared";

/**
 * Saves (or refreshes) a plan for offline use: asks the server for fresh attachment URLs (they
 * expire after about 5 minutes, so right before the download) and hands the job to the worker.
 * Throws when the server refuses or the download of the view fails.
 */
export async function savePlanOffline(
  planId: string,
  onProgress?: (done: number, total: number) => void,
): Promise<OfflinePlanMeta> {
  const refs = await getOfflineAttachmentUrls(planId);
  if (!refs.ok) throw new Error("offline-not-allowed");
  return saveOfflinePlan(planId, refs.value, onProgress);
}
