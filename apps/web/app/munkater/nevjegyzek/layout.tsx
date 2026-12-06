import type { ReactNode } from "react";
import { requireModule } from "@/server/modules";

/**
 * The directory (Nevjegyzek, D-51): the whole subtree belongs to the `ws.directory` module, so a church with the module off
 * (switch or plan, D-25) gets a 404 here, not only a hidden nav item. `can()` still decides who
 * may use it.
 */
export default async function ModuleLayout({ children }: { children: ReactNode }) {
  await requireModule("ws.directory");
  return <>{children}</>;
}
