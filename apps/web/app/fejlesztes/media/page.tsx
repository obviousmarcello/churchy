import { AdminHeader } from "@/components/admin/admin-page";
import { getT } from "@/i18n/server";
import { assertDevRoutesVisible } from "@/lib/dev-routes";
import { loadMediaLibrary } from "./actions";
import { MediaLibraryDemo } from "./library-client";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("dev.media"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

// The library lives in the visitor's demo store, and HIDE_DEV_ROUTES is read at runtime.
export const dynamic = "force-dynamic";

export default async function MediaDemoPage() {
  assertDevRoutesVisible();
  const t = await getT("dev.media");
  const initial = await loadMediaLibrary();
  return (
    <div className="grid gap-8">
      <AdminHeader title={t("title")} lead={t("lead")} />
      <MediaLibraryDemo initial={initial} />
    </div>
  );
}
