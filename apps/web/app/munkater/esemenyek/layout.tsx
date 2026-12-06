import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getModuleState } from "@/server/modules";

/**
 * Események merges two surfaces (owner decision 2026-12-06): the website's events (module
 * `events`) and the workspace's internal events (module `ws.music.events`). The section is a 404
 * only when **both** are off (switch or plan, D-25); each page then checks its own surface, and
 * the website event pages and actions need `events` on their own.
 */
export default async function EventsLayout({ children }: { children: ReactNode }) {
  const modules = await getModuleState();
  if (!modules.has("events") && !modules.has("ws.music.events")) notFound();
  return <>{children}</>;
}
