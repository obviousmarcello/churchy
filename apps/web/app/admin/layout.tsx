import type { ReactNode } from "react";
import { AppFrame } from "@/components/app/app-frame";
import { AreaHome } from "@/components/area-home";
import { getT } from "@/i18n/server";
import { getAdminSections } from "@/server/admin";

/**
 * Shell of every `/admin` route (website editing, D-18): the merged Munkatér app shell
 * (`AppFrame`, spec §4.1), where website editing is the *Weboldal* section beside the workspace.
 * An actor without any admin section gets the no-access notice of the area landing page instead.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const [sections, t] = await Promise.all([getAdminSections(), getT("admin.dashboard")]);
  if (sections.length === 0) {
    return <AreaHome area="admin" title={t("title")} lead={t("lead")} />;
  }
  return <AppFrame>{children}</AppFrame>;
}
