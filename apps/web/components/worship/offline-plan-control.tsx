"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Button } from "@churchy/ui";
import { useT } from "@/i18n/client";
import {
  getOfflinePlan,
  listOfflinePlans,
  offlineSupported,
  removeOfflinePlan,
  storageStatus,
  type StorageStatus,
} from "@/lib/offline-plans/client";
import { savePlanOffline } from "@/lib/offline-plans/save";
import { formatBytes, offlineViewPath, type OfflinePlanMeta } from "@/lib/offline-plans/shared";

const savedAtFormat = new Intl.DateTimeFormat("hu-HU", {
  timeZone: "Europe/Budapest",
  dateStyle: "medium",
  timeStyle: "short",
});

/**
 * "Offline mentés" on the plan page (D-69 AC3): saves the plan and its attachments on this device,
 * shows the saved size and time, refreshes and removes the copy, and warns above 200 MB in total.
 * `ownerPersonId` is the signed-in person: copies saved for somebody else are dropped.
 */
export function OfflinePlanControl({
  planId,
  planUpdatedAt,
  ownerPersonId,
}: {
  planId: string;
  planUpdatedAt: string;
  ownerPersonId: string;
}) {
  const t = useT("munkater.offlinePlans.control");
  const [supported, setSupported] = useState(false);
  const [meta, setMeta] = useState<OfflinePlanMeta | null>(null);
  const [storage, setStorage] = useState<StorageStatus | null>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    const plans = await listOfflinePlans();
    // A copy saved for another user (shared device) goes away.
    for (const p of plans.filter((x) => x.ownerPersonId !== ownerPersonId)) {
      await removeOfflinePlan(p.planId);
    }
    const mine = plans.filter((x) => x.ownerPersonId === ownerPersonId);
    setMeta((await getOfflinePlan(planId)) ?? null);
    setStorage(await storageStatus(mine));
  }, [ownerPersonId, planId]);

  useEffect(() => {
    // Feature detection runs after mount (the server render has no `indexedDB`); set from a callback.
    const timer = setTimeout(() => {
      const ok = offlineSupported();
      setSupported(ok);
      if (ok) void reload();
    }, 0);
    return () => clearTimeout(timer);
  }, [reload]);

  if (!supported) return null;

  const save = async () => {
    setError(false);
    setBusy({ done: 0, total: 1 });
    try {
      await savePlanOffline(planId, (done, total) => setBusy({ done, total }));
    } catch {
      setError(true);
    } finally {
      setBusy(null);
      await reload();
    }
  };
  const remove = async () => {
    await removeOfflinePlan(planId);
    await reload();
  };

  const outdated = meta !== null && meta.updatedAt !== planUpdatedAt;

  return (
    <section
      aria-labelledby="offline-h"
      className="flex flex-col gap-2 rounded-card border border-hairline p-3"
      data-testid="offline-control"
    >
      <h2 id="offline-h" className="font-heading text-fs-5 font-bold">
        {t("title")}
      </h2>
      {meta === null ? (
        <p className="m-0 text-muted">{t("lead")}</p>
      ) : (
        <p className="m-0" data-testid="offline-saved">
          {t("saved", {
            size: formatBytes(meta.bytes),
            when: savedAtFormat.format(new Date(meta.savedAt)),
          })}
        </p>
      )}
      {outdated ? <p className="m-0 text-warning">{t("outdated")}</p> : null}
      {meta !== null && meta.failed.length > 0 ? (
        <Alert tone="warning" title={t("failedFilesTitle")}>
          <p>{t("failedFiles", { files: meta.failed.join(", ") })}</p>
        </Alert>
      ) : null}
      {busy !== null ? (
        <p role="status" className="m-0 text-muted">
          {t("busy", { done: busy.done, total: busy.total })}
        </p>
      ) : null}
      {error ? (
        <Alert tone="danger" title={t("errorTitle")}>
          <p>{t("errorBody")}</p>
        </Alert>
      ) : null}
      {storage?.warn ? (
        <Alert tone="warning" title={t("warnTitle")}>
          <p>{t("warnBody", { size: formatBytes(storage.savedBytes) })}</p>
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={save} disabled={busy !== null}>
          {meta === null ? t("save") : t("refresh")}
        </Button>
        {meta !== null ? (
          <>
            {/* A plain link: the document request is what the service worker serves offline. */}
            <a
              href={offlineViewPath(planId)}
              className="inline-flex items-center rounded-card border border-hairline px-3 py-2"
              data-testid="offline-open"
            >
              {t("open")}
            </a>
            <Button type="button" variant="outline" onClick={remove} disabled={busy !== null}>
              {t("remove")}
            </Button>
          </>
        ) : null}
      </div>
    </section>
  );
}
