import type { ReactNode } from "react";
import { AdminScope } from "@churchy/ui";
import { AreaHome } from "@/components/area-home";
import { OfflineBar } from "@/components/music/offline-bar";
import { Toaster } from "@/components/music/ui/toast";
import { MusicModuleFlags } from "@/components/music/app-config";
import { getT } from "@/i18n/server";
import { getWorkspaceSections, isWorkspaceModuleOn } from "@/server/workspace-nav";

/**
 * Layout of the stage routes under `/munkater` (`vetites/*`, `kotta`): full-bleed pages in the
 * stage scheme with no app shell, so no menu is mounted behind them (not in the tab order, not in
 * the accessibility tree). The URL space is the same as the app's (`app/munkater/layout.tsx`); the
 * guard is the same too: anyone without a workspace section gets the no-access notice, and each
 * page still goes through `requireWorkspaceModule()` / `can()`. Preparation pages (`proba`,
 * `vetitesi-temak`, `keverpult`) stay in the app shell.
 */
export default async function StageLayout({ children }: { children: ReactNode }) {
  const [sections, home, ocr, songpraise] = await Promise.all([
    getWorkspaceSections(),
    getT("munkater.home"),
    isWorkspaceModuleOn("ws.music.songs.ocr"),
    isWorkspaceModuleOn("ws.music.songs.songpraise"),
  ]);
  if (sections.length === 0) {
    return <AreaHome area="workspace" title={home("title")} lead={home("lead")} />;
  }
  return (
    <AdminScope data-scheme="dark" data-stage="" className="min-h-dvh">
      <MusicModuleFlags modules={{ "songs.ocr": ocr, "songs.songpraise": songpraise }}>
        {children}
      </MusicModuleFlags>
      <Toaster />
      <OfflineBar />
    </AdminScope>
  );
}
