import { AdminScope, Alert, PageShell } from "@churchy/ui";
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
  const [t, common] = await Promise.all([getT("dev.media"), getT("common")]);
  const initial = await loadMediaLibrary();
  return (
    <AdminScope>
      <PageShell skipLinkLabel={common("skipToContent")}>
        <div className="mx-auto w-full max-w-(--content-max) px-(--gutter) py-10">
          <header>
            <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
              {t("title")}
            </h1>
            <p className="mt-4 max-w-[68ch] text-fs-4">{t("lead")}</p>
            <Alert tone="info" className="mt-6">
              {t("devNotice")}
            </Alert>
          </header>
          <div className="mt-8">
            <MediaLibraryDemo initial={initial} />
          </div>
        </div>
      </PageShell>
    </AdminScope>
  );
}
