import { notFound } from "next/navigation";
import { Alert } from "@churchy/ui";
import { AdminHeader } from "@/components/admin/admin-page";
import { SiteBuilderForm } from "@/components/platform/site-builder/site-builder-form";
import { getT } from "@/i18n/server";
import { canServer } from "@/lib/permissions/server";
import { siteBuilderMode, tenantOptionsFor } from "@/server/site-builder-run";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("platform.siteBuilder"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/** *Weboldal-építő* (operators only): paste a church website's address, get a draft site. */
export default async function SiteBuilderPage() {
  // Visibility is decided by `can()`; for everyone else the page does not exist.
  if (!(await canServer("platform.siteBuilder.use", { kind: "platform" }))) notFound();
  const t = await getT("platform.siteBuilder");
  const mode = siteBuilderMode();
  const tenants = await tenantOptionsFor(mode);
  return (
    <div className="grid gap-6">
      <AdminHeader title={t("title")} lead={t("lead")} />
      {mode === "demo" ? (
        <Alert tone="info" title={t("notice.demoTitle")} data-testid="site-builder-demo-notice">
          <p>{t("notice.demoBody")}</p>
        </Alert>
      ) : null}
      {mode === "off" ? (
        <Alert tone="warning" title={t("notice.offTitle")} data-testid="site-builder-off-notice">
          <p>{t("notice.offBody")}</p>
        </Alert>
      ) : (
        <SiteBuilderForm tenants={tenants} />
      )}
    </div>
  );
}
