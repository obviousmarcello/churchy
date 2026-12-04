import type { Location } from "@churchy/contracts";
import { weekdayName } from "@churchy/hu";
import type { ScheduleDay } from "@churchy/schedule";
import { FormattedDate } from "@churchy/ui";
import { getT } from "@/i18n/server";
import {
  languageName,
  weekRangeLabel,
  type ServiceTypeOption,
  type WeekNav,
} from "@/lib/service-schedule/view";
import { ListingDay, ListingEntries, ListingEntry } from "./listing";

/** The first service of the shown week that has not ended and is not cancelled. */
function nextServiceOf(days: readonly ScheduleDay[], now: number): string | null {
  for (const day of days) {
    for (const service of day.services) {
      if (service.status !== "cancelled" && Date.parse(service.endsAt) >= now) return service.id;
    }
  }
  return null;
}

/**
 * The public service schedule's week in Újság: a timetable listing, one ruled row per day with the
 * weekday and date on the left and the services as mono times beside it. Same data, test ids
 * (`schedule-days`, `data-date`, `aria-current="date"`) and exception markup as the plain list;
 * today is a spot bar under the weekday, the next service of the current week is named. In print it
 * is black on white, two columns, one A4 page.
 */
export async function BulletinScheduleWeek({
  week,
  days,
  locations,
  showLocation,
  serviceTypes,
  today,
  now,
}: {
  week: WeekNav;
  days: readonly ScheduleDay[];
  locations: readonly Location[];
  showLocation: boolean;
  serviceTypes: readonly ServiceTypeOption[];
  today: string;
  now: number;
}) {
  const [t, home] = await Promise.all([getT("public.schedule"), getT("public.home")]);
  const locationName = new Map(locations.map((l) => [l.id, l.name]));
  const nextId = week.isCurrentWeek ? nextServiceOf(days, now) : null;
  return (
    <section aria-labelledby="schedule-week-heading" className="pt-2 print:pt-0">
      <h2
        id="schedule-week-heading"
        className="font-mono text-[0.8125rem] font-semibold uppercase print:text-[10pt]"
        data-testid="schedule-week-heading"
      >
        {t("weekHeading", { range: weekRangeLabel(week) })}
      </h2>
      {locations.length === 0 ? (
        <p className="mt-4 text-muted">{t("noLocations")}</p>
      ) : (
        <ol className="bulletin-week mt-3 border-b-[1.5px] border-ink" data-testid="schedule-days">
          {days.map((day) => {
            const isToday = day.date === today;
            const { liturgicalDayName, publicHolidayName } = day.dayContext;
            const context = [liturgicalDayName, publicHolidayName].filter(
              (name, i, all): name is string => !!name && all.indexOf(name) === i,
            );
            return (
              <ListingDay
                key={day.date}
                date={day.date}
                current={isToday}
                label={
                  <>
                    {weekdayName(day.date, { capitalize: true })}
                    <span className="sr-only">, </span>
                    {isToday ? (
                      <span className="ml-2 align-[0.15em] font-mono text-[0.6875rem] font-semibold tracking-normal uppercase">
                        {t("today")}
                      </span>
                    ) : null}
                  </>
                }
                sub={
                  <>
                    <FormattedDate value={day.date} format="monthDay" />
                    {context.length > 0 ? (
                      <span className="block normal-case">{context.join(" · ")}</span>
                    ) : null}
                  </>
                }
              >
                {day.services.length === 0 ? (
                  <p className="font-mono text-[0.8125rem] text-muted uppercase">
                    {t("noServices")}
                  </p>
                ) : (
                  <ListingEntries>
                    {day.services.map((service) => (
                      <ListingEntry
                        key={service.id}
                        service={service}
                        place={showLocation ? locationName.get(service.locationId) : null}
                        serviceTypes={serviceTypes}
                        labels={{
                          badge: (status) => t(`badges.${status}`),
                          language: (code) => t("language", { language: languageName(code) }),
                          originalTime: (time) => t("originalTime", { time }),
                          next: home("boardNext"),
                        }}
                        next={service.id === nextId}
                        past={Date.parse(service.endsAt) < now}
                        large
                      />
                    ))}
                  </ListingEntries>
                )}
              </ListingDay>
            );
          })}
        </ol>
      )}
    </section>
  );
}
