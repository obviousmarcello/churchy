import type { Location } from "@churchy/contracts";
import type { ScheduleDay } from "@churchy/schedule";
import { getT } from "@/i18n/server";
import {
  languageName,
  weekRangeLabel,
  type ServiceTypeOption,
  type WeekNav,
} from "@/lib/service-schedule/view";
import { BoardWeek } from "./tiles";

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
 * The public service schedule's week on the board (Tábla): one rail per day with its services as
 * time tiles. Same data, test ids (`schedule-days`, `data-date`) and `aria-current="date"` as the
 * plain list; the next service of the current week is ringed.
 */
export async function BoardScheduleWeek({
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
  const t = await getT("public.schedule");
  const home = await getT("public.home");
  return (
    <section aria-labelledby="schedule-week-heading" className="pt-4 print:mt-3 print:pt-0">
      <h2
        id="schedule-week-heading"
        className="font-heading text-fs-5 font-semibold tracking-[0.04em] uppercase print:text-[13pt]"
        data-testid="schedule-week-heading"
      >
        {t("weekHeading", { range: weekRangeLabel(week) })}
      </h2>
      {locations.length === 0 ? (
        <p className="mt-4 text-board-muted">{t("noLocations")}</p>
      ) : (
        <div className="mt-3">
          <BoardWeek
            days={days}
            locations={locations}
            showLocation={showLocation}
            serviceTypes={serviceTypes}
            today={today}
            now={now}
            nextServiceId={week.isCurrentWeek ? nextServiceOf(days, now) : null}
            labels={{
              today: t("today"),
              noServices: t("noServices"),
              badge: (status) => t(`badges.${status}`),
              language: (code) => t("language", { language: languageName(code) }),
              originalTime: (time) => t("originalTime", { time }),
              next: home("boardNext"),
            }}
          />
        </div>
      )}
    </section>
  );
}
