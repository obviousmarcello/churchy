import type { Location } from "@churchy/contracts";
import type { ScheduleDay, Service } from "@churchy/schedule";
import { ArrowRightIcon, FormattedDate, cn } from "@churchy/ui";
import { todayInBudapest, weekdayName } from "@churchy/hu";
import { getT } from "@/i18n/server";
import type { NextServicesView } from "@/lib/home/next-services";
import { languageName, type ServiceTypeOption } from "@/lib/service-schedule/view";
import { termRoutePath } from "@/lib/term-routes";
import { getSiteHref } from "@/server/site-base";
import { BoardEntries, BoardEntry, BoardRail, BoardWeek, type EntryLabels } from "./tiles";

/**
 * Tábla's home board (theme A, SDD §7.1, D-10): the masthead continues into today's and
 * tomorrow's services as large time tiles, the next one ringed in the marker colour, then the
 * upcoming changes, each showing what it changes. *Az egész hét* unfolds the whole week in place
 * (a `<details>`, so it works without JavaScript). Everything fits one phone screen until the
 * week is unfolded.
 */
export async function ServiceBoard({
  view,
  now,
  locations,
  serviceTypes,
  week,
}: {
  view: NextServicesView;
  now: Date;
  locations: readonly Location[];
  serviceTypes: readonly ServiceTypeOption[];
  week: { days: readonly ScheduleDay[]; today: string } | null;
}) {
  const [t, schedule, siteHref] = await Promise.all([
    getT("public.home"),
    getT("public.schedule"),
    getSiteHref(),
  ]);
  const href = siteHref(termRoutePath(t, "serviceSchedule"));
  const showLocation = locations.length > 1;
  const locationName = new Map(locations.map((l) => [l.id, l.name]));
  const place = (service: Service) =>
    showLocation ? locationName.get(service.locationId) : undefined;
  const labels: EntryLabels = {
    badge: (status) => schedule(`badges.${status}`),
    language: (code) => schedule("language", { language: languageName(code) }),
    originalTime: (time) => schedule("originalTime", { time }),
    next: t("boardNext"),
    inProgress: t("inProgress"),
  };
  const nextId = view.next?.id ?? null;
  // A changed service that already stands on a shown day is not listed again under Változások.
  const shown = new Set(view.days.flatMap((day) => day.services.map((service) => service.id)));
  const changes = view.exceptions.filter((line) => !shown.has(line.service.id));
  // Only *Ma* and *Holnap* need the date spelled out; any later day already is the date.
  const today = todayInBudapest(now);
  const tomorrow = todayInBudapest(new Date(now.getTime() + 86_400_000));

  return (
    <section
      aria-labelledby="home-next-services"
      data-board=""
      data-testid="next-services"
      data-home-section="nextServices"
    >
      <div className="mx-auto w-full max-w-(--content-max) px-(--gutter) pt-3 pb-4 sm:pt-7 sm:pb-10 lg:pt-10 lg:pb-14">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-1 pb-1 sm:gap-y-3 sm:pb-5">
          <h2
            id="home-next-services"
            className="font-heading text-[clamp(1.875rem,1.3rem+2.6vw,3.5rem)] leading-[1.02] font-semibold text-balance"
          >
            {t("nextServices")}
          </h2>
          <a
            href={href}
            data-testid="next-services-all"
            className="inline-flex min-h-11 items-center gap-2 font-heading text-fs-3 font-semibold text-board-text underline decoration-marker decoration-2 underline-offset-[0.4em] hover:decoration-[3px]"
          >
            {t("fullSchedule")}
            <ArrowRightIcon className="size-4" />
          </a>
        </div>

        {view.days.length === 0 ? (
          <p
            className="border-t border-board-rail py-5 font-heading text-fs-4 text-board-muted"
            data-testid="next-services-empty"
          >
            {t("nextServicesNone")}
          </p>
        ) : (
          <ol data-testid="next-services-days">
            {view.days.map((day) => (
              <BoardRail
                key={day.date}
                date={day.date}
                testId="next-services-day"
                label={<FormattedDate value={day.date} format="relative" now={now} />}
                sub={
                  day.date === today || day.date === tomorrow ? (
                    <>
                      {weekdayName(day.date)}, <FormattedDate value={day.date} format="monthDay" />
                    </>
                  ) : null
                }
              >
                <BoardEntries>
                  {day.services.map((service) => (
                    <BoardEntry
                      key={service.id}
                      testId="next-service"
                      service={service}
                      place={place(service)}
                      serviceTypes={serviceTypes}
                      labels={labels}
                      size="lg"
                      next={service.id === nextId}
                      inProgress={service.inProgress}
                    />
                  ))}
                </BoardEntries>
              </BoardRail>
            ))}
            {changes.length > 0 ? (
              <BoardRail
                testId="next-services-exceptions"
                label={t("changesHeading")}
                sub={
                  view.moreExceptions > 0 ? (
                    <a href={href} className="text-board-text underline underline-offset-4">
                      {t("changesMoreShort", { count: view.moreExceptions })}
                    </a>
                  ) : null
                }
              >
                <BoardEntries>
                  {changes.map((line) => (
                    <BoardEntry
                      key={`${line.exceptionId}-${line.service.id}`}
                      service={line.service}
                      place={place(line.service)}
                      serviceTypes={serviceTypes}
                      labels={labels}
                      size="md"
                      compactReason
                      dateLabel={<FormattedDate value={line.date} format="monthDay" />}
                    />
                  ))}
                </BoardEntries>
              </BoardRail>
            ) : null}
          </ol>
        )}
        {view.moreServices > 0 ? (
          <p
            className="pt-2 font-heading text-fs-2 text-board-muted"
            data-testid="next-services-more"
          >
            {t("moreServices", { count: view.moreServices })}
          </p>
        ) : null}

        {week && week.days.length > 0 ? (
          <details
            className="group/week mt-2 border-t border-board-rail pt-3 sm:mt-4 sm:pt-5"
            data-testid="board-week"
          >
            <summary
              className={cn(
                "inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-button border border-board-muted px-4 font-heading text-fs-3 font-semibold [&::-webkit-details-marker]:hidden",
                "hover:bg-[color-mix(in_oklab,var(--board-text)_10%,transparent)]",
              )}
            >
              {t("boardWeek")}
              <ArrowRightIcon className="size-4 rotate-90 transition-transform duration-(--dur-2) group-open/week:-rotate-90" />
            </summary>
            <h3 className="sr-only">{t("boardWeekTitle")}</h3>
            <div className="mt-4">
              <BoardWeek
                days={week.days}
                locations={locations}
                showLocation={showLocation}
                serviceTypes={serviceTypes}
                today={week.today}
                now={now.getTime()}
                nextServiceId={nextId}
                labels={{
                  ...labels,
                  today: schedule("today"),
                  noServices: schedule("noServices"),
                }}
              />
            </div>
          </details>
        ) : null}
      </div>
    </section>
  );
}
