import type { ReactNode } from "react";
import { requireModule } from "@/server/modules";

/**
 * The duty rota (*Szolgálati beosztás*, FR-812): the whole subtree belongs to the `ws.rota`
 * module, so a church with the module off (switch or plan, D-25) gets a 404 here, not only a
 * hidden nav item. `can()` still decides who may assign and swap.
 */
export default async function ModuleLayout({ children }: { children: ReactNode }) {
  await requireModule("ws.rota");
  return <>{children}</>;
}
