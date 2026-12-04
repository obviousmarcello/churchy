import type { Location } from "@churchy/contracts";
import type { Service } from "@churchy/schedule";
import { todayInBudapest, weekdayName } from "@churchy/hu";
import { ArrowRightIcon, FormattedDate } from "@churchy/ui";
import { getT } from "@/i18n/server";
import type { NextServicesView } from "@/lib/home/next-services";
import { languageName, type ServiceTypeOption } from "@/lib/service-schedule/view";
import { termRoutePath } from "@/lib/term-routes";
import { getSiteHref } from "@/server/site-base";
import { ListingDay, ListingEntries, ListingEntry, type ListingLabels } from "./listing";

/**
 * The `nextServices` section of the home in Újság: the full version of what the ribbon names, as a
 * mono timetable (today and tomorrow, else the next services) followed by the upcoming changes,
 * each showing what it changes. Same view model and test ids as every theme's block.
 */
export async function ServiceListing({
  view,
  now,
  locations,
  serviceTypes,
}: {
  view: NextServicesView;
  now: Date;
  locations: readonly Location[];
  serviceTypes: readonly ServiceTypeOption[];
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
  const labels: ListingLabels = {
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
  const today = todayInBudapest(now);
  const tomorrow = todayInBudapest(new Date(now.getTime() + 86_400_000));

  return (
    <section
      aria-labelledby="home-next-services"
      data-testid="next-services"
      data-home-section="nextServices"
      className="mx-auto w-full max-w-(--content-max) px-(--gutter) py-10 lg:py-14"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 pb-3">
        <h2
          id="home-next-services"
          className="text-[clamp(1.875rem,1.3rem+2.6vw,3rem)] leading-none font-extrabold tracking-[-0.03em] text-balance"
        >
          {t("nextServices")}
        </h2>
        <a
          href={href}
          data-testid="next-services-all"
          className="inline-flex min-h-11 items-center gap-1.5 font-mono text-[0.8125rem] text-ink underline decoration-spot decoration-2 underline-offset-[0.35em] hover:decoration-4"
        >
          {t("fullSchedule")}
          <ArrowRightIcon className="size-4" />
        </a>
      </div>

      {view.days.length === 0 ? (
        <p
          className="border-t-[1.5px] border-ink py-5 text-fs-4 text-muted"
          data-testid="next-services-empty"
        >
          {t("nextServicesNone")}
        </p>
      ) : (
        <ol data-testid="next-services-days">
          {view.days.map((day) => (
            <ListingDay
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
              <ListingEntries>
                {day.services.map((service) => (
                  <ListingEntry
                    key={service.id}
                    testId="next-service"
                    service={service}
                    place={place(service)}
                    serviceTypes={serviceTypes}
                    labels={labels}
                    large
                    next={service.id === nextId}
                    inProgress={service.inProgress}
                  />
                ))}
              </ListingEntries>
            </ListingDay>
          ))}
          {changes.length > 0 ? (
            <ListingDay
              testId="next-services-exceptions"
              label={t("changesHeading")}
              sub={
                view.moreExceptions > 0 ? (
                  <a href={href} className="underline underline-offset-4">
                    {t("changesMoreShort", { count: view.moreExceptions })}
                  </a>
                ) : null
              }
            >
              <ListingEntries>
                {changes.map((line) => (
                  <ListingEntry
                    key={`${line.exceptionId}-${line.service.id}`}
                    service={line.service}
                    place={place(line.service)}
                    serviceTypes={serviceTypes}
                    labels={labels}
                    dateLabel={<FormattedDate value={line.date} format="monthDay" />}
                  />
                ))}
              </ListingEntries>
            </ListingDay>
          ) : null}
        </ol>
      )}
      {view.moreServices > 0 ? (
        <p className="pt-2 font-mono text-[0.75rem] text-muted" data-testid="next-services-more">
          {t("moreServices", { count: view.moreServices })}
        </p>
      ) : null}
    </section>
  );
}
