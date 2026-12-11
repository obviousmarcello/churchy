"use client";

import Link from "next/link";
import { FileUpIcon } from "lucide-react";

import { buttonVariants } from "@/components/music/ui/button";
import { useT } from "@/i18n/client";

// Only song admins see the link (`canEditSongs`). This only hides it: the import actions check
// `music.song.manage` again.
export function ImportSongsLink() {
  const t = useT("munkater.songImport");
  return (
    <Link href="/munkater/enektar/import" className={buttonVariants({ variant: "outline" })}>
      <FileUpIcon />
      {/* Phones: the icon only, so the header stays on one line. */}
      <span className="max-sm:sr-only">{t("navLink")}</span>
    </Link>
  );
}
