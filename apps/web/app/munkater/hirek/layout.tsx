import type { ReactNode } from "react";
import { requireModule } from "@/server/modules";

/**
 * The internal notice board (*Belső hírek*, FR-508): the whole subtree belongs to the `ws.board`
 * module, so a church with the module off (switch or plan, D-25) gets a 404 here, not only a
 * hidden nav item. `can()` still decides who reads and who writes.
 */
export default async function ModuleLayout({ children }: { children: ReactNode }) {
  await requireModule("ws.board");
  return <>{children}</>;
}
