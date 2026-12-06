import { notFound } from "next/navigation";
import { AdminScope, Container, PageShell } from "@churchy/ui";
import { PlatformFooter } from "@/components/platform/platform-footer";
import { PlatformHeader } from "@/components/platform/platform-header";
import { SetupWizard } from "@/components/setup/setup-wizard";
import { getT } from "@/i18n/server";
import { demoModeEnabled } from "@/lib/demo/flag";
import { demoSiteBase } from "@/lib/site-base";
import { demoDirectory } from "@/server/data-adapters";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("admin.setup"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

/**
 * Public entry of the first-setup wizard (D-34), demo mode only: a prospective church pastes its
 * website's address and gets a draft site. Outside demo mode the wizard is in the admin
 * (`/munkater/beallitasok/inditas`) and this page does not exist.
 */
export default async function NewChurchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!demoModeEnabled()) notFound();
  // The landing page's field (`?cim=`): the address is filled in and the import starts at once.
  const { cim } = await searchParams;
  const initialAddress = typeof cim === "string" ? cim.trim().slice(0, 300) : "";
  // The wizard's end state links to a finished example site (the demo's default church).
  const example = demoDirectory().contexts.find(
    (c) => c.kind === "tenant" && c.id === demoDirectory().defaultTenantId,
  );
  const [t, common] = await Promise.all([getT("admin.setup"), getT("common")]);
  return (
    <AdminScope data-scheme="auto" className="min-h-dvh bg-surface">
      <PageShell
        skipLinkLabel={common("skipToContent")}
        header={<PlatformHeader />}
        footer={<PlatformFooter />}
      >
        <Container className="grid gap-8 py-10 lg:py-14">
          <header className="grid gap-3">
            <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em] lg:text-[2.5rem]">
              {t("title")}
            </h1>
            <p className="m-0 max-w-prose text-fs-4 text-muted">{t("lead")}</p>
          </header>
          <SetupWizard
            initialAddress={initialAddress}
            {...(example?.slug ? { exampleSiteHref: demoSiteBase(example.slug) } : {})}
          />
        </Container>
      </PageShell>
    </AdminScope>
  );
}
