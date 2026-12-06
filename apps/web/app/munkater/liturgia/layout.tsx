import type { ReactNode } from "react";
import { requireModule } from "@/server/modules";

/**
 * Worship planning (D-64, D-66 ... D-68): the whole subtree belongs to the `ws.worship` module, so a church with the module off
 * (switch or plan, D-25) gets a 404 here, not only a hidden nav item. `can()` still decides who
 * may use it.
 */
export default async function ModuleLayout({ children }: { children: ReactNode }) {
  await requireModule("ws.worship");
  return <>{children}</>;
}
