import type { ReactNode } from "react";
import { requireModule } from "@/server/modules";

/**
 * Teams (Csapatok, D-51): the whole subtree belongs to the `ws.teams` module, so a church with the module off
 * (switch or plan, D-25) gets a 404 here, not only a hidden nav item. `can()` still decides who
 * may use it.
 */
export default async function ModuleLayout({ children }: { children: ReactNode }) {
  await requireModule("ws.teams");
  return <>{children}</>;
}
