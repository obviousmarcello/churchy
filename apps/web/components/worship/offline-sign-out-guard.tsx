"use client";

import { useEffect, useRef } from "react";
import { clearOfflinePlans } from "@/lib/offline-plans/client";

/**
 * Rendered inside the sign-out form: when the form is submitted, every offline plan is removed
 * from this device (D-69 AC3: a saved plan is only for the signed-in user's own device).
 */
export function OfflineSignOutGuard() {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = marker.current?.closest("form");
    if (!form) return;
    const onSubmit = () => clearOfflinePlans();
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, []);
  return <span ref={marker} hidden />;
}
