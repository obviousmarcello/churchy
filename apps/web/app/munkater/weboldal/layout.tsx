import type { ReactNode } from "react";
import { AdminAreaGate } from "@/components/admin/admin-area-gate";

/** Website editing in the Munkatér app (formerly `/admin`): the shell is `app/munkater/layout.tsx`. */
export default function WebsiteLayout({ children }: { children: ReactNode }) {
  return <AdminAreaGate>{children}</AdminAreaGate>;
}
