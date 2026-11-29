import type { Metadata } from "next";
import { OpeningHoursSchema, type GeoPoint, type Location } from "@churchy/contracts";
import { Address, Alert, PageShell, Phone, SectionHeading } from "@churchy/ui";
import { ContactForm } from "@/components/public/contact-form";
import { RouteLinks } from "@/components/public/location-access";
import { LocationList } from "@/components/public/location-list";
import { MapFacade } from "@/components/public/map-facade";
import { OpeningHours } from "@/components/public/opening-hours";
import { PublicSiteHeader } from "@/components/site-header";
import { getT } from "@/i18n/server";
import { jsonLdScript, toHuAddress } from "@/lib/locations";
import { CONTACT_PATH } from "@/lib/seo";
import { getChurchJsonLd } from "@/server/public-seo";
import { getPublicCtx } from "@/server/public-site";
import { getRequestRepositories } from "@/server/repositories";
import { sendContactMessage } from "./actions";
import { PublicPageHeader } from "@/components/public/public-page-header";
import { getSiteHref, isDraftSite } from "@/server/site-base";

/** Privacy notice (SDD §6 legal pages). */
const PRIVACY_PATH = "/adatkezeles";

async function load() {
  const [{ tenants, locations }, ctx] = await Promise.all([
    getRequestRepositories(),
    getPublicCtx(),
  ]);
  const [tenant, list] = await Promise.all([tenants.current(ctx), locations.list(ctx)]);
  return { tenant, locations: list };
}

export async function generateMetadata(): Promise<Metadata> {
  const [{ tenant }, t, siteHref] = await Promise.all([
    load(),
    getT("public.contact"),
    getSiteHref(),
  ]);
  return {
    title: tenant ? `${t("title")} · ${tenant.name}` : t("title"),
    alternates: { canonical: siteHref(CONTACT_PATH) },
  };
}

/** *Kapcsolat* (FR-008, SDD §7.5, D-12): contact details, office hours, map and contact form. */
export default async function ContactPage() {
  const [{ tenant, locations }, t, common, churchJsonLd, siteHref, draft, draftT] =
    await Promise.all([
      load(),
      getT("public.contact"),
      getT("common"),
      getChurchJsonLd(),
      getSiteHref(),
      isDraftSite(),
      getT("public.siteBuilder.draftSite"),
    ]);
  const contact = tenant?.siteConfig.contact ?? {};
  const officeHours = OpeningHoursSchema.parse(contact.officeHours ?? {});
  const mapped = locations.find((l): l is Location & { geo: GeoPoint } => l.geo !== null);

  return (
    <PageShell skipLinkLabel={common("skipToContent")} header={<PublicSiteHeader />}>
      {churchJsonLd ? (
        <script
          type="application/ld+json"
          // The church's structured data (D-17); escaped JSON from our own data, see `jsonLdScript`.
          dangerouslySetInnerHTML={{ __html: jsonLdScript(churchJsonLd) }}
        />
      ) : null}
      <div className="mx-auto grid w-full max-w-(--content-max) gap-12 px-(--gutter) py-10">
        <PublicPageHeader title={t("title")} lead={t("lead")} />

        <div className="grid gap-12 lg:grid-cols-2">
          <section aria-labelledby="contact-details" className="grid content-start gap-4">
            <SectionHeading id="contact-details" title={t("detailsHeading")} />
            <dl className="grid gap-3 text-fs-3" data-testid="contact-details">
              {contact.address ? (
                <div>
                  <dt className="font-semibold">{t("address")}</dt>
                  <dd>
                    <Address address={toHuAddress(contact.address)} />
                  </dd>
                </div>
              ) : null}
              {contact.phone ? (
                <div>
                  <dt className="font-semibold">{t("phone")}</dt>
                  <dd>
                    <Phone value={contact.phone} link className="text-primary underline" />
                  </dd>
                </div>
              ) : null}
              {contact.email ? (
                <div>
                  <dt className="font-semibold">{t("email")}</dt>
                  <dd>
                    <a href={`mailto:${contact.email}`} className="text-primary underline">
                      {contact.email}
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>
            {mapped ? (
              <>
                <RouteLinks location={mapped} />
                <MapFacade name={mapped.name} geo={mapped.geo} />
              </>
            ) : null}
          </section>

          <section aria-labelledby="office-hours" className="grid content-start gap-4">
            <SectionHeading id="office-hours" title={t("officeHoursHeading")} />
            <OpeningHours hours={officeHours} testId="office-hours" />
          </section>
        </div>

        <section aria-labelledby="contact-form-heading" className="grid gap-4">
          <SectionHeading id="contact-form-heading" title={t("form.heading")} />
          {draft ? (
            // A generated demo website takes no submissions: the form is not rendered at all.
            <Alert tone="info" title={draftT("formsNoticeTitle")} data-testid="draft-forms-notice">
              {draftT("formsNotice")}
            </Alert>
          ) : (
            <ContactForm action={sendContactMessage} privacyHref={siteHref(PRIVACY_PATH)} />
          )}
        </section>

        {locations.length > 0 ? (
          <section aria-labelledby="contact-locations" className="grid gap-4">
            <SectionHeading id="contact-locations" title={t("locationsHeading")} />
            <LocationList locations={locations} headingLevel={3} />
          </section>
        ) : null}
      </div>
    </PageShell>
  );
}
