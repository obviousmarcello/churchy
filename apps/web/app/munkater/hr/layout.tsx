import type { ReactNode } from "react";
import { requireModule } from "@/server/modules";

/**
 * HR requests (D-71 ... D-74): the whole subtree belongs to the `ws.hr` module, so a church with the module off
 * (switch or plan, D-25) gets a 404 here, not only a hidden nav item. `can()` still decides who
 * may use it.
 */
export default async function ModuleLayout({ children }: { children: ReactNode }) {
  await requireModule("ws.hr");
  return <>{children}</>;
}
