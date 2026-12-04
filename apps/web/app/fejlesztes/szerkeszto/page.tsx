import { AdminHeader } from "@/components/admin/admin-page";
import { getT } from "@/i18n/server";
import { assertDevRoutesVisible } from "@/lib/dev-routes";
import { loadMediaLibrary } from "../media/actions";
import { EditorDemo } from "./editor-demo";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("dev.editor"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

// HIDE_DEV_ROUTES is read at runtime and the picker reads the visitor's demo media library.
export const dynamic = "force-dynamic";

export default async function EditorDemoPage() {
  assertDevRoutesVisible();
  const t = await getT("dev.editor");
  const initialMedia = await loadMediaLibrary();
  return (
    <div className="grid gap-8">
      <AdminHeader title={t("title")} lead={t("lead")} />
      <EditorDemo initialMedia={initialMedia} />
    </div>
  );
}
