import Link from "next/link";
import type { Calendar } from "@churchy/contracts";
import { monthName } from "@churchy/hu";
import { Button, Checkbox, ChevronDownIcon, FormattedDate, cn } from "@churchy/ui";
import { getT } from "@/i18n/server";
import {
  CALENDAR_PARAM,
  DATE_PARAM,
  FILTERED_PARAM,
  LAYERS,
  LAYER_PARAM,
  VIEWS,
  VIEW_PARAM,
  calendarQuery,
  stepDate,
  type CalendarParams,
  type CalendarView,
} from "@/lib/workspace/calendar";
import type { EntryLabels } from "./entry-labels";

const BASE = "/munkater/naptar";
/** One segment of a joined button group (previous / today / next, and the view switcher). */
const segmentClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center px-3.5 text-fs-3 font-medium text-text no-underline " +
  "transition-colors duration-(--dur-2) hover:bg-hover " +
  "[&:not(:first-child)]:border-l [&:not(:first-child)]:border-border " +
  "aria-[current=page]:bg-primary-soft aria-[current=page]:font-semibold aria-[current=page]:text-primary";
const groupClass =
  "inline-flex overflow-hidden rounded-control border border-border-strong bg-surface-raised";

/** Heading text of the shown period: the month, the week range or the day. */
export function PeriodTitle({ view, date }: { view: CalendarView | "auto"; date: string }) {
  switch (view) {
    case "nap":
      return <FormattedDate value={date} />;
    case "het":
      return <FormattedDate value={date} format="weekRange" />;
    case "napirend":
      return <FormattedDate value={date} format="short" />;
    default:
      return <>{`${date.slice(0, 4)}. ${monthName(Number(date.slice(5, 7)))}`}</>;
  }
}

/**
 * View switcher, previous / next / today and the layer + calendar filter (a plain GET form, so it
 * works without JavaScript). The filter is a disclosure to keep the phone screen calm.
 */
export async function CalendarToolbar({
  params,
  today,
  calendars,
  labels,
}: {
  params: CalendarParams;
  today: string;
  calendars: readonly Calendar[];
  labels: EntryLabels;
}) {
  const t = await getT("munkater.calendar");
  const effective: CalendarView = params.view === "auto" ? "honap" : params.view;
  const q = (patch: Partial<CalendarParams>) => `${BASE}?${calendarQuery(params, patch)}`;
  return (
    <div className="flex flex-col gap-3" data-testid="calendar-toolbar">
      <div className="flex flex-wrap items-center gap-3">
        <div className={groupClass} data-print="hide">
          <Link
            href={q({ date: stepDate(effective, params.date, -1) })}
            className={segmentClass}
            rel="prev"
          >
            {t("previous")}
          </Link>
          <Link href={q({ date: today })} className={segmentClass}>
            {t("today")}
          </Link>
          <Link
            href={q({ date: stepDate(effective, params.date, 1) })}
            className={segmentClass}
            rel="next"
          >
            {t("next")}
          </Link>
        </div>
        <nav aria-label={t("viewSwitcher")} className={groupClass}>
          {VIEWS.map((view) => (
            <Link
              key={view}
              href={q({ view })}
              aria-current={params.view === view ? "page" : undefined}
              // The automatic view is the month on wide screens and the agenda on phones.
              className={cn(
                segmentClass,
                params.view === "auto" &&
                  view === "honap" &&
                  "md:bg-primary-soft md:font-semibold md:text-primary",
                params.view === "auto" &&
                  view === "napirend" &&
                  "max-md:bg-primary-soft max-md:font-semibold max-md:text-primary",
              )}
              data-view={view}
            >
              {t(`views.${view}`)}
            </Link>
          ))}
        </nav>
      </div>
      <details className="group/filter border-y border-border" data-testid="calendar-filter">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-fs-3 font-medium text-muted hover:text-text [&::-webkit-details-marker]:hidden">
          <ChevronDownIcon
            size="sm"
            className="transition-transform duration-(--dur-2) group-open/filter:rotate-180"
          />
          {t("filter")}
        </summary>
        <form method="get" action={BASE} className="grid gap-5 pt-1 pb-4 sm:grid-cols-2">
          {params.view !== "auto" ? (
            <input type="hidden" name={VIEW_PARAM} value={params.view} />
          ) : null}
          <input type="hidden" name={DATE_PARAM} value={params.date} />
          <input type="hidden" name={FILTERED_PARAM} value="1" />
          <fieldset className="grid gap-1">
            <legend className="font-semibold">{t("layersLegend")}</legend>
            {LAYERS.map((layer) => (
              <Checkbox
                key={layer}
                name={LAYER_PARAM}
                value={layer}
                label={labels.layers[layer]}
                defaultChecked={params.layers.includes(layer)}
              />
            ))}
          </fieldset>
          {calendars.length > 0 ? (
            <fieldset className="grid gap-1">
              <legend className="font-semibold">{t("calendarsLegend")}</legend>
              {calendars.map((calendar) => (
                <Checkbox
                  key={calendar.id}
                  name={CALENDAR_PARAM}
                  value={calendar.id}
                  label={calendar.name}
                  help={undefined}
                  defaultChecked={
                    params.calendarIds.length === 0 || params.calendarIds.includes(calendar.id)
                  }
                />
              ))}
            </fieldset>
          ) : null}
          <div className="sm:col-span-2">
            <Button type="submit" variant="outline">
              {t("applyFilter")}
            </Button>
          </div>
        </form>
      </details>
    </div>
  );
}
