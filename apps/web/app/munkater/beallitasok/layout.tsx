import type { ReactNode } from "react";
import { AdminAreaGate } from "@/components/admin/admin-area-gate";

/** Church settings in the Munkatér app (formerly `/admin`): the shell is `app/munkater/layout.tsx`. */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return <AdminAreaGate>{children}</AdminAreaGate>;
}
