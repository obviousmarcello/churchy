import type { Metadata } from "next";
import { LockIcon } from "lucide-react";

import { PageHeader } from "@/components/music/page-header";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/music/ui/empty";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/server/music/auth";
import { requireWorkspaceModule } from "@/server/workspace-nav";
import { ImportWizard } from "./import-wizard";

// 500 songs are written one by one (SongRepo has no bulk write): allow the action to take a while.
export const maxDuration = 120;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("munkater.songImport");
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** *Énekek importálása CSV-ből* (D-64 AC3/AC4). Needs `music.song.manage`; the actions check it again. */
export default async function SongImportPage() {
  const [user, t] = await Promise.all([requirePageUser(), getT("munkater.songImport")]);
  await requireWorkspaceModule("ws.music.songs");
  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title={t("title")}
        back={{ href: "/munkater/enektar", label: t("back") }}
      />
      {user.canEditSongs ? (
        <ImportWizard />
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LockIcon />
            </EmptyMedia>
            <EmptyTitle>{t("forbidden.title")}</EmptyTitle>
            <EmptyDescription>{t("forbidden.description")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
}
