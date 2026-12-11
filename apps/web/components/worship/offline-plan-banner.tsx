"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { PlanItem } from "@churchy/contracts";
import { Alert, Button } from "@churchy/ui";
import { WifiOffIcon } from "lucide-react";
import { useT } from "@/i18n/client";
import { getOfflinePlan, getSavedPlanData } from "@/lib/offline-plans/client";
import { savePlanOffline } from "@/lib/offline-plans/save";
import type { OfflinePlanData, OfflinePlanMeta } from "@/lib/offline-plans/shared";
import { diffPlan } from "@/lib/worship/plan-flow";

function subscribe(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}
function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

const savedAtFormat = new Intl.DateTimeFormat("hu-HU", {
  timeZone: "Europe/Budapest",
  dateStyle: "medium",
  timeStyle: "short",
});

/** `diffPlan` only reads id, title and keyOverride; the saved JSON has those. */
const asItems = (data: OfflinePlanData) => data.items as unknown as PlanItem[];

/**
 * The banner of the offline plan view only (D-69 AC3): says that the saved copy is shown while the
 * device is offline, and when the connection is back it compares the saved version with the
 * server's (`updatedAt`), summarises the changes (`diffPlan`) and offers to refresh the copy.
 */
export function OfflinePlanBanner({ planId, dataPath }: { planId: string; dataPath: string }) {
  const t = useT("munkater.offlinePlans.banner");
  const online = useOnline();
  const [meta, setMeta] = useState<OfflinePlanMeta | null>(null);
  const [reconnected, setReconnected] = useState(false);
  const [changes, setChanges] = useState<string[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const wasOffline = useRef(false);

  const check = useCallback(async () => {
    try {
      const [saved, savedMeta] = await Promise.all([
        getSavedPlanData(planId),
        getOfflinePlan(planId),
      ]);
      setMeta(savedMeta);
      const response = await fetch(dataPath, { cache: "no-store", credentials: "same-origin" });
      if (!response.ok || saved === null) return;
      const fresh = (await response.json()) as OfflinePlanData;
      if (fresh.updatedAt === saved.updatedAt) return setChanges(null);
      const diff = diffPlan(asItems(saved), asItems(fresh));
      const lines: string[] = [
        ...diff.added.map((i) => t("added", { title: i.title })),
        ...diff.removed.map((i) => t("removed", { title: i.title })),
        ...diff.moved.map((m) => t("moved", { title: m.item.title })),
        ...diff.keyChanges.map((k) => t("keyChanged", { title: k.item.title })),
      ];
      if (fresh.title !== saved.title) lines.push(t("renamed", { title: fresh.title }));
      setChanges(lines);
    } catch {
      // Still no real connection: the saved copy stays as it is.
    }
  }, [planId, dataPath, t]);

  useEffect(() => {
    void getOfflinePlan(planId).then(setMeta);
  }, [planId]);

  // The connection state changes arrive as events; the state is set from the handlers, not the body.
  useEffect(() => {
    const goneOffline = () => {
      wasOffline.current = true;
    };
    const backOnline = () => {
      if (wasOffline.current) setReconnected(true);
      void check();
    };
    window.addEventListener("offline", goneOffline);
    window.addEventListener("online", backOnline);
    // The first look at the server's copy runs after mount, outside the effect body.
    const first = setTimeout(() => {
      if (navigator.onLine) void check();
      else wasOffline.current = true;
    }, 0);
    return () => {
      clearTimeout(first);
      window.removeEventListener("offline", goneOffline);
      window.removeEventListener("online", backOnline);
    };
  }, [check]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await savePlanOffline(planId);
      window.location.reload();
    } catch {
      setRefreshing(false);
    }
  };

  return (
    <div className="flex flex-col gap-2" data-testid="offline-plan-banner">
      {!online ? (
        <div
          role="status"
          data-testid="offline-banner"
          className="flex items-center gap-3 rounded-card border border-hairline bg-surface-raised p-3"
        >
          <WifiOffIcon aria-hidden className="size-5 shrink-0 text-muted" />
          <span>
            {meta
              ? t("offline", { when: savedAtFormat.format(new Date(meta.savedAt)) })
              : t("offlineNoMeta")}
          </span>
        </div>
      ) : null}
      {online && reconnected ? (
        <Alert tone="info" title={t("reconnected")}>
          <div data-testid="reconnected" className="flex flex-col gap-2">
            {changes === null ? (
              <p>{t("unchanged")}</p>
            ) : (
              <>
                <p>{t("changed")}</p>
                {changes.length > 0 ? (
                  <ul className="m-0 list-disc pl-6">
                    {changes.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : null}
                <Button
                  type="button"
                  onClick={refresh}
                  disabled={refreshing}
                  className="self-start"
                >
                  {t("refresh")}
                </Button>
              </>
            )}
          </div>
        </Alert>
      ) : null}
      {online && !reconnected && changes !== null ? (
        <Alert tone="warning" title={t("changed")}>
          <Button type="button" onClick={refresh} disabled={refreshing} className="self-start">
            {t("refresh")}
          </Button>
        </Alert>
      ) : null}
    </div>
  );
}
