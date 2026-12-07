import type { ReactNode } from "react";
import { AreaHome } from "@/components/area-home";
import { AppFrame } from "@/components/app/app-frame";
import { Toaster } from "@/components/music/ui/toast";
import { MusicModuleFlags } from "@/components/music/app-config";
import { getT } from "@/i18n/server";
import { getAdminSections } from "@/server/admin";
import { getWorkspaceSections, isWorkspaceModuleOn } from "@/server/workspace-nav";

/**
 * Shell of every `/munkater` route (D-53, SDD §20): the one Munkatér app shell (`AppFrame`, spec
 * §4.1) with the workspace sections and the website-editing sections (`/munkater/weboldal`,
 * `/munkater/beallitasok`, formerly `/admin`) the actor may use (`filterNav()` → `can()`) and
 * whose module is on. Anyone without any section gets the no-access notice of the area landing
 * page instead; a single page that the actor may not open shows its own notice (`AdminPage`).
 * Pages are private, never cached (`next.config.ts` headers) and `noindex` (metadata of the pages).
 */
export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const [sections, website, home, ocr, songpraise] = await Promise.all([
    getWorkspaceSections(),
    getAdminSections(),
    getT("munkater.home"),
    isWorkspaceModuleOn("ws.music.songs.ocr"),
    isWorkspaceModuleOn("ws.music.songs.songpraise"),
  ]);
  if (sections.length === 0 && website.length === 0) {
    return <AreaHome area="workspace" title={home("title")} lead={home("lead")} />;
  }
  return (
    <AppFrame>
      {/* Flags of the copied music components that are not tied to one page (D-phase 7: OCR reads on the device). */}
      <MusicModuleFlags modules={{ "songs.ocr": ocr, "songs.songpraise": songpraise }}>
        {children}
      </MusicModuleFlags>
      {/* The toasts of the copied music forms ("Elmentve." …); the one stack of the workspace. */}
      <Toaster />
    </AppFrame>
  );
}
