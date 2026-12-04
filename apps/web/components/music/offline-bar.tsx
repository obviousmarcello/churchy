"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { WifiOffIcon } from "lucide-react";

import { useI18n } from "@/i18n/music/client";

function subscribe(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

/** The server and the first render assume a connection; the browser's value follows. */
function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/**
 * The notice of a stage page that lost its connection after it was loaded: the page stays as it
 * is (dark, with what the device already has) and says so at the bottom, over the toasts. It
 * sets `--offline-bar-height` so the toast stack moves above it. A page that is loaded while the
 * device is offline is not reached by this: that needs a service worker with a fetch handler.
 */
export function OfflineBar() {
  const { m } = useI18n();
  const online = useOnline();
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (!online && bar.current) {
      root.style.setProperty("--offline-bar-height", `${bar.current.offsetHeight}px`);
    }
    return () => {
      root.style.removeProperty("--offline-bar-height");
    };
  }, [online]);

  if (online) return null;
  return (
    <div
      ref={bar}
      role="status"
      data-testid="offline-bar"
      className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-center gap-3 border-t bg-surface-raised px-4 py-3 text-center text-fs-2 text-text"
    >
      <WifiOffIcon aria-hidden className="size-5 shrink-0 text-muted" />
      {m.common.offline.banner}
    </div>
  );
}
