import type { ReactNode } from "react";
import type { HomeSection } from "@churchy/contracts";
import { dayWindow, expandEvents, richTextPlain } from "@churchy/events";
import { addDays, todayInBudapest, weekdayName } from "@churchy/hu";
import { ArrowRightIcon, FormattedDate, FormattedTime } from "@churchy/ui";
import { occurrenceHref, recurrenceText } from "@/components/events/event-parts";
import { getT } from "@/i18n/server";
import { DEFAULT_COUNT, sectionCount } from "@/lib/home/sections";
import { EVENTS_CALENDAR_PATH } from "@/lib/seo";
import { eventPath } from "@/lib/events/public-event";
import { followingRows, pickLead, regularGroups } from "@/lib/ujsag/front-page";
import { getRequestNow } from "@/server/clock";
import {
  getPublicLocations,
  listPublicEvents,
  type PublicOccurrence,
} from "@/server/public-events";
import { getSiteHref } from "@/server/site-base";

/** Days ahead the front page looks for gatherings. */
const LOOKAHEAD_DAYS = 90;

/**
 * Újság's front page (theme B, the `events` section of the home): one lead story and a dated list,
 * never a grid of equal cards.
 *
 * - Left, the lead gathering as a very large headline, a two-line lead and a row of mono facts
 *   (when, time, where) each under a short spot bar. Beside the facts, once per page, the one
 *   overprint: a spot block multiplied over an ink-tinted date stamp.
 * - Right, "Következő alkalmak": the dated rows after it.
 * - Under both, "Rendszeres alkalmaink": the church's recurring gatherings by category, from the
 *   events data only (nothing is invented; the row is omitted when there is none).
 *
 * The lead is the first upcoming one-off event, else the first upcoming occurrence (see
 * `pickLead`). Everything is plain HTML and links.
 */
export async function FrontPage({ section }: { section: HomeSection }) {
  const now = await getRequestNow();
  const today = todayInBudapest(now);
  const window = dayWindow(today, addDays(today, LOOKAHEAD_DAYS));
  const [t, home, eventsT, events, locations, href] = await Promise.all([
    getT("public.bulletin"),
    getT("public.home"),
    getT("public.events"),
    listPublicEvents(window),
    getPublicLocations(),
    getSiteHref(),
  ]);
  const occurrences = expandEvents(events, window);
  const lead = pickLead(occurrences, now.getTime());
  const rows = followingRows(
    occurrences,
    lead,
    now.getTime(),
    sectionCount(section.settings, DEFAULT_COUNT.events),
  );
  const regular = regularGroups(events);
  const place = (occ: PublicOccurrence) =>
    occ.event.locationId ? (locations.get(occ.event.locationId)?.name ?? null) : null;

  if (lead === null) {
    return (
      <section
        aria-labelledby="home-following"
        data-testid="home-events"
        data-home-section="events"
        className="mx-auto w-full max-w-(--content-max) px-(--gutter) py-10 lg:py-14"
      >
        <h2 id="home-following" className="text-fs-6 font-extrabold tracking-[-0.02em]">
          {home("eventsTitle")}
        </h2>
        <p className="mt-3 max-w-(--measure) text-fs-4">{home("eventsEmpty")}</p>
        <p className="mt-1 text-muted">{home("eventsEmptyHint")}</p>
      </section>
    );
  }

  const description = lead.event.body ? richTextPlain(lead.event.body).trim() : "";
  const multiDay = lead.lastDate !== lead.date;

  return (
    <section aria-labelledby="home-lead" data-testid="home-events" data-home-section="events">
      <div className="mx-auto grid w-full max-w-(--content-max) px-(--gutter) lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <article
          data-testid="home-lead"
          className="py-8 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:content-start lg:gap-x-10 lg:border-r-[3px] lg:border-ink lg:py-10 lg:pr-12"
        >
          <h2
            id="home-lead"
            className="lg:col-start-1 text-[clamp(2.75rem,1.5rem+5.4vw,4.75rem)] leading-[0.92] font-extrabold tracking-[-0.03em] text-balance [overflow-wrap:anywhere] hyphens-auto"
          >
            <a
              href={href(occurrenceHref(lead))}
              className="text-ink no-underline decoration-spot decoration-[5px] underline-offset-[0.12em] hover:underline"
            >
              {lead.event.title}
            </a>
          </h2>
          {description ? (
            <p className="mt-4 line-clamp-2 max-w-[30em] lg:col-start-1 text-[1.125rem] leading-[1.45] text-muted lg:text-[1.25rem]">
              {description}
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-5 lg:col-start-1">
            <dl className="flex flex-wrap gap-x-7 gap-y-4">
              <Fact label={t("time")}>
                {lead.allDay ? (
                  eventsT("allDay")
                ) : lead.endMs > lead.startMs ? (
                  <FormattedTime value={lead.start} end={lead.end} />
                ) : (
                  <FormattedTime value={lead.start} />
                )}
              </Fact>
              {place(lead) ? <Fact label={t("where")}>{place(lead)}</Fact> : null}
            </dl>
          </div>
          <div
            className="bulletin-stamp mt-8 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:mt-0 lg:justify-self-end"
            data-testid="home-stamp"
          >
            <span className="bulletin-stamp-num" aria-hidden="true">
              {Number(lead.date.slice(8, 10))}
            </span>
            <span className="bulletin-stamp-cap">
              {weekdayName(lead.date)} <FormattedDate value={lead.date} format="monthDay" />
              {multiDay ? (
                <>
                  {" – "}
                  <FormattedDate value={lead.lastDate} format="monthDay" />
                </>
              ) : null}
            </span>
          </div>
        </article>

        <section
          aria-labelledby="home-following"
          data-testid="home-following"
          className="border-t-[3px] border-ink py-8 lg:border-t-0 lg:py-10 lg:pl-12"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="home-following" className="text-fs-6 font-extrabold tracking-[-0.02em]">
              {t("followingTitle")}
            </h2>
            <a
              href={href(EVENTS_CALENDAR_PATH)}
              className="inline-flex min-h-11 items-center gap-1.5 font-mono text-[0.8125rem] text-ink underline decoration-spot decoration-2 underline-offset-[0.35em] hover:decoration-4"
            >
              {home("eventsCalendar")}
              <ArrowRightIcon className="size-4" />
            </a>
          </div>
          {rows.length === 0 ? (
            <p className="mt-3 border-t-[1.5px] border-ink pt-3 text-muted">
              {home("eventsEmpty")}
            </p>
          ) : (
            <ol className="mt-2">
              {rows.map((occ) => (
                <li
                  key={`${occ.event.id}-${occ.start}`}
                  data-testid="home-event"
                  data-date={occ.date}
                  className="relative grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-4 border-t-[1.5px] border-ink py-3.5"
                >
                  <div aria-hidden="true" data-event-date="" className="flex flex-col">
                    <span>{Number(occ.date.slice(8, 10))}</span>
                    <span>{weekdayName(occ.date)}</span>
                  </div>
                  <div className="grid min-w-0 content-start gap-0.5">
                    <h3 className="text-fs-5 leading-tight font-semibold tracking-[-0.01em]">
                      <a
                        href={href(occurrenceHref(occ))}
                        className="text-ink no-underline after:absolute after:inset-0 hover:underline hover:decoration-spot hover:decoration-[3px] hover:underline-offset-4"
                      >
                        {occ.event.title}
                      </a>
                    </h3>
                    <p className="font-mono text-[0.75rem] leading-snug text-muted">
                      {occ.allDay ? eventsT("allDay") : <FormattedTime value={occ.start} />}
                      {place(occ) ? ` · ${place(occ)}` : null}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {regular.length > 0 ? (
        <div className="border-t-[3px] border-ink">
          <section
            aria-labelledby="home-regular"
            data-testid="home-regular"
            className="mx-auto grid w-full max-w-(--content-max) gap-x-8 gap-y-6 px-(--gutter) py-6 sm:grid-cols-2 lg:grid-cols-[minmax(0,0.8fr)_repeat(4,minmax(0,1fr))]"
          >
            <h2
              id="home-regular"
              className="text-fs-5 leading-tight font-extrabold tracking-[-0.02em] sm:col-span-2 lg:col-span-1"
            >
              {t("regularTitle")}
            </h2>
            {regular.map(({ category, series }) => (
              <div key={category} data-testid="home-regular-group" className="min-w-0">
                <h3 className="text-fs-4 leading-tight font-bold">{category}</h3>
                <ul className="mt-1.5 grid gap-1.5">
                  {series.map((event) => (
                    <li key={event.id} className="grid">
                      <a
                        href={href(eventPath(event))}
                        className="text-fs-2 font-semibold text-ink no-underline hover:underline hover:decoration-spot hover:decoration-2 hover:underline-offset-4"
                      >
                        {event.title}
                      </a>
                      <span className="font-mono text-[0.75rem] leading-snug text-muted">
                        {recurrenceText(event, { withTime: true })}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </div>
      ) : null}
    </section>
  );
}

/** One mono fact under a short spot bar. The label is for screen readers (the bar is the cue). */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bulletin-fact">
      <dt className="sr-only">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
