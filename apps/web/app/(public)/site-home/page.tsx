import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { HomeSection } from "@churchy/contracts";
import type { EffectiveConfig } from "@churchy/presets";
import { EmptyState, MegaphoneIcon, PageShell, SectionHeading, cn } from "@churchy/ui";
import { LatestAnnouncementTeaser } from "@/components/announcements/latest-teaser";
import {
  CtaSection,
  CustomTextSection,
  EventsSection,
  HeroSection,
  LiveBanner,
  MapSection,
  NewsSection,
  QuoteSection,
} from "@/components/home/home-sections";
import { NextServicesStrip } from "@/components/home/next-services";
import { PublicSiteHeader } from "@/components/site-header";
import { getT } from "@/i18n/server";
import { homeBands, type Band } from "@/lib/home/sections";
import { SITE_BASE_HEADER } from "@/lib/site-base";
import { jsonLdScript } from "@/lib/locations";
import { getRequestNow } from "@/server/clock";
import { getHomeNextServices, getHomeWeek } from "@/server/public-schedule";
import { publicThemeStructure } from "@/server/public-theme";
import { BulletinHome } from "@/components/ujsag/home";
import { ServiceBoard } from "@/components/tabla/service-board";
import { getChurchJsonLd, getPublicSite } from "@/server/public-seo";
import { getRequestRepositories } from "@/server/repositories";
import { getSiteHref } from "@/server/site-base";

/**
 * Home page of the request's church (D-10, SDD §7.1): the sections of the church's site config
 * (`effectiveConfig().home`) in their configured order; sections of disabled modules are already
 * dropped by the config. The *next services* card is resolved by `@churchy/schedule` at the
 * request's clock, so *Ma / Holnap* are right after midnight without any edit.
 */

export async function generateMetadata(): Promise<Metadata> {
  const [site, t, siteHref] = await Promise.all([
    getPublicSite(),
    getT("public.home"),
    getSiteHref(),
  ]);
  if (site === null) return {};
  const church = site.tenant.name;
  return {
    title: { absolute: church },
    description: t("metaDescription", { church }),
    alternates: { canonical: siteHref("/") },
  };
}

export default async function HomePage() {
  // The church's home is only served through a church site (the proxy marks it); `/site-home`
  // itself is not a public URL.
  if (!(await headers()).has(SITE_BASE_HEADER)) notFound();
  const site = await getPublicSite();
  if (site === null) notFound();
  const { config, tenant } = site;
  const [common, now] = await Promise.all([getT("common"), getRequestNow()]);
  const [jsonLd, structure] = await Promise.all([getChurchJsonLd(now), publicThemeStructure()]);
  const board = structure === "board";
  const bulletin = structure === "bulletin";
  // Tábla (theme A): the service board is the first screen, so it has no hero and comes first.
  const sections = board
    ? [
        ...config.home.filter((s) => s.type === "nextServices"),
        ...config.home.filter((s) => s.type !== "hero" && s.type !== "nextServices"),
      ]
    : config.home;
  // Újság (theme B) has no hero either: the masthead and the front page are the first screen.
  const hasHero = !bulletin && sections.some((s) => s.type === "hero");

  return (
    <PageShell
      skipLinkLabel={common("skipToContent")}
      header={<PublicSiteHeader currentHref="/" />}
    >
      {jsonLd ? (
        <script
          type="application/ld+json"
          // The church's structured data (D-17); escaped JSON from our own data, see `jsonLdScript`.
          dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
        />
      ) : null}
      {hasHero ? null : <h1 className="sr-only">{tenant.name}</h1>}
      {bulletin ? (
        <BulletinHome sections={sections} />
      ) : (
        (board ? boardBands(sections) : homeBands(sections)).map((band, i) => (
          <BandView key={i} band={band} balanced={board} />
        ))
      )}
    </PageShell>
  );
}

/**
 * Tábla: the announcement sheet is a band of its own (the main column with its earlier Sundays),
 * and the news and events that follow share one balanced band below it.
 */
function boardBands(sections: readonly HomeSection[]): Band[] {
  const bands: Band[] = [];
  sections.forEach((section, order) => {
    if (
      section.type === "announcements" ||
      (section.type !== "news" && section.type !== "events")
    ) {
      bands.push({ kind: "wide", section });
      return;
    }
    let band = bands.at(-1);
    if (band?.kind !== "columns") {
      band = { kind: "columns", left: [], right: [] };
      bands.push(band);
    }
    band[section.type === "news" ? "left" : "right"].push({ section, order });
  });
  return bands;
}

async function BandView({ band, balanced = false }: { band: Band; balanced?: boolean }) {
  if (band.kind === "wide") return <WideSection section={band.section} />;
  // A column that is empty (e.g. no announcements section) lets the other take the full width.
  const both = band.left.length > 0 && band.right.length > 0;
  return (
    <div className="mx-auto w-full max-w-(--content-max) px-(--gutter) py-10 lg:py-14">
      <div
        className={cn(
          "grid gap-12 lg:items-start lg:gap-16",
          both && (balanced ? "lg:grid-cols-2" : "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"),
        )}
      >
        {[band.left, band.right].map((column, i) => (
          // Columns collapse to one on a phone; `order` keeps the configured order there.
          <div key={i} className="contents lg:flex lg:flex-col lg:gap-14">
            {column.map(({ section, order }) => (
              <div key={section.id} style={{ order }} data-home-section={section.type}>
                <ColumnSection section={section} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

async function ColumnSection({ section }: { section: HomeSection }) {
  const [site, t] = await Promise.all([getPublicSite(), getT("public.home")]);
  if (site === null) return null;
  switch (section.type) {
    case "announcements": {
      const title = (await getT("public.announcements"))("teaserTitle");
      return (
        <LatestAnnouncementTeaser
          empty={
            <section
              aria-labelledby="home-announcements"
              className="flex flex-col gap-4"
              data-testid="announcements-empty"
            >
              <SectionHeading id="home-announcements" title={title} />
              <EmptyState size="sm" icon={<MegaphoneIcon />} title={t("announcementsEmpty")} />{" "}
            </section>
          }
        />
      );
    }
    case "news":
      return <NewsSection section={section} />;
    case "events":
      return <EventsSection section={section} />;
    default:
      return null;
  }
}

async function WideSection({ section }: { section: HomeSection }) {
  const site = await getPublicSite();
  if (site === null) return null;
  const { config } = site;
  if (section.type === "hero") return <HeroSection config={config} />;
  if (section.type === "announcements") {
    // Tábla's sheet band (see `boardBands`).
    return (
      <div
        className="mx-auto w-full max-w-(--content-max) px-(--gutter) py-10 lg:py-14"
        data-home-section="announcements"
      >
        <ColumnSection section={section} />
      </div>
    );
  }
  if (section.type === "nextServices") {
    // A full-bleed strip right below the hero; it carries its own `data-home-section`.
    const [view, now, repos] = await Promise.all([
      getHomeNextServices(),
      getRequestNow(),
      getRequestRepositories(),
    ]);
    if (view === null) return null;
    const locations = await repos.locations.list(site.ctx);
    if ((await publicThemeStructure()) === "board") {
      const week = await getHomeWeek();
      return (
        <ServiceBoard
          view={view}
          now={now}
          locations={locations}
          serviceTypes={config.serviceTypes}
          week={week}
        />
      );
    }
    return (
      <NextServicesStrip
        view={view}
        now={now}
        locations={locations}
        serviceTypes={config.serviceTypes}
      />
    );
  }
  const content = await wideContent(section, config);
  if (content === null) return null;
  return (
    <div
      className="mx-auto w-full max-w-(--content-max) px-(--gutter) py-6 lg:py-10"
      data-home-section={section.type}
    >
      {content}
    </div>
  );
}

/**
 * The content of a full-width section, or null when it has nothing to show (so no empty padded
 * band is rendered). The section components are async functions, awaited here for that reason.
 */
async function wideContent(section: HomeSection, config: EffectiveConfig) {
  switch (section.type) {
    case "livestream":
      return LiveBanner({ config });
    case "map":
      return MapSection({ config });
    case "quote":
      return QuoteSection({ section });
    case "cta":
      return CtaSection({ section });
    case "customText":
      return CustomTextSection({ section });
    default:
      return null;
  }
}
