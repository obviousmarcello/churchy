import type { ReactNode } from "react";
import { requireModule } from "@/server/modules";

/**
 * Internal documents library (FR-507, D-79): the whole subtree belongs to the `ws.docs` module, so
 * a church with the module off (switch or plan) gets a 404 here, not only a hidden nav item.
 */
export default async function DocumentsLayout({ children }: { children: ReactNode }) {
  await requireModule("ws.docs");
  return <>{children}</>;
}
