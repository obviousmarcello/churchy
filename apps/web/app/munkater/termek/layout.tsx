import type { ReactNode } from "react";
import { requireModule } from "@/server/modules";

/**
 * Booking links of the rooms (notifications point here): the whole subtree belongs to the `ws.rooms` module, so a church with the module off
 * (switch or plan, D-25) gets a 404 here, not only a hidden nav item. `can()` still decides who
 * may use it.
 */
export default async function ModuleLayout({ children }: { children: ReactNode }) {
  await requireModule("ws.rooms");
  return <>{children}</>;
}
