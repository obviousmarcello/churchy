import type { ReactNode } from "react";
import { getT } from "@/i18n/server";
import { getAdminSections } from "@/server/admin";
import { AdminNoAccess } from "./admin-page";

/**
 * Gate of the website-editing (`/munkater/weboldal`) and settings (`/munkater/beallitasok`)
 * sections inside the Munkatér shell: an actor who may open none of the sections (decided by
 * `can()` through `getAdminSections()`) sees the no-access notice instead of the page. Single
 * pages still check their own section (`AdminPage section=…`); mutations go through `withPolicy()`.
 */
export async function AdminAreaGate({ children }: { children: ReactNode }) {
  const [sections, t] = await Promise.all([getAdminSections(), getT("admin.dashboard")]);
  if (sections.length > 0) return <>{children}</>;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">{t("title")}</h1>
      <AdminNoAccess />
    </div>
  );
}
