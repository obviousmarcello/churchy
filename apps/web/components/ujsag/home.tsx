import type { HomeSection } from "@churchy/contracts";
import type { EffectiveConfig } from "@churchy/presets";
import { LatestAnnouncementTeaser } from "@/components/announcements/latest-teaser";
import {
  CtaSection,
  CustomTextSection,
  LiveBanner,
  MapSection,
  QuoteSection,
} from "@/components/home/home-sections";
import { getT } from "@/i18n/server";
import { getRequestNow } from "@/server/clock";
import { getHomeNextServices } from "@/server/public-schedule";
import { getPublicSite } from "@/server/public-seo";
import { getRequestRepositories } from "@/server/repositories";
import { FrontPage } from "./front-page";
import { NewsColumns } from "./news-columns";
import { PeopleRow } from "./people-row";
import { ServiceListing } from "./service-listing";

/**
 * The sections of an Újság home, in the church's configured order (FR-107). The hero is dropped
 * (the masthead and the front page are the first screen); the `events` section is the front page
 * and comes first, where the `nextServices` section keeps its place as the full timetable the
 * ribbon summarises. The staff row ("Akikkel találkozol") is not a configurable section: it goes
 * before the map (or last) when the church has the staff module and public people.
 */
export async function BulletinHome({ sections }: { sections: readonly HomeSection[] }) {
  const events = sections.filter((s) => s.type === "events");
  const rest = sections.filter((s) => s.type !== "hero" && s.type !== "events");
  const mapAt = rest.findIndex((s) => s.type === "map");
  const people = <PeopleRow key="people" />;
  const ordered: Array<HomeSection | "people"> = [...events, ...rest];
  ordered.splice(mapAt === -1 ? ordered.length : events.length + mapAt, 0, "people");
  return (
    <>
      {ordered.map((entry, i) => (
        <div
          key={entry === "people" ? "people" : entry.id}
          className={i === 0 ? "" : "border-t-[3px] border-ink"}
        >
          {entry === "people" ? people : <Section section={entry} />}
        </div>
      ))}
    </>
  );
}

async function Section({ section }: { section: HomeSection }) {
  const site = await getPublicSite();
  if (site === null) return null;
  const { config } = site;
  switch (section.type) {
    case "events":
      return <FrontPage section={section} />;
    case "news":
      return <NewsColumns section={section} />;
    case "announcements": {
      const [t, announcements] = await Promise.all([
        getT("public.home"),
        getT("public.announcements"),
      ]);
      return (
        <div
          className="mx-auto w-full max-w-(--content-max) px-(--gutter) py-10 lg:py-14"
          data-home-section="announcements"
        >
          <LatestAnnouncementTeaser
            empty={
              <section aria-labelledby="home-announcements" data-testid="announcements-empty">
                <h2 id="home-announcements" className="text-fs-6 font-extrabold tracking-[-0.02em]">
                  {announcements("teaserTitle")}
                </h2>
                <p className="mt-3 text-fs-4">{t("announcementsEmpty")}</p>
              </section>
            }
          />
        </div>
      );
    }
    case "nextServices": {
      const [view, now, repos] = await Promise.all([
        getHomeNextServices(),
        getRequestNow(),
        getRequestRepositories(),
      ]);
      if (view === null) return null;
      const locations = await repos.locations.list(site.ctx);
      return (
        <ServiceListing
          view={view}
          now={now}
          locations={locations}
          serviceTypes={config.serviceTypes}
        />
      );
    }
    default: {
      const content = await wideContent(section, config);
      if (content === null) return null;
      return (
        <div
          className="mx-auto w-full max-w-(--content-max) px-(--gutter) py-8 lg:py-12"
          data-home-section={section.type}
        >
          {content}
        </div>
      );
    }
  }
}

/** Livestream, map, quote, call to action and free text keep their shared sections. */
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
