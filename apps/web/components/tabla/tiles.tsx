import type { Location } from "@churchy/contracts";
import { formatTime, weekdayName } from "@churchy/hu";
import type { ScheduleDay, Service } from "@churchy/schedule";
import { FormattedDate, FormattedTime, cn } from "@churchy/ui";
import type { ReactNode } from "react";
import {
  DEFAULT_LANGUAGE,
  capitalize,
  exceptionBadge,
  serviceTypeLabel,
  type ServiceTypeOption,
} from "@/lib/service-schedule/view";
import type { WeekDaysLabels } from "@/components/schedule/week-days";

/**
 * Tábla (theme A, the hymn board): times are set like hymn numbers, as pale slot tiles on the
 * board. State is a mark on the tile, never a colour alone, and the word is always written beside
 * it: the next service is ringed in the marker colour, a cancelled one is a hollow tile struck
 * through, a changed one has its corner cut, an extra one is framed in the marker.
 */
export type TileState = "regular" | "next" | "cancelled" | "modified" | "added" | "past";

export function TimeTile({
  time,
  state = "regular",
  size = "md",
}: {
  time: string;
  state?: TileState;
  size?: "lg" | "md" | "sm";
}) {
  const struck = state === "cancelled";
  return (
    <span
      data-tile={state}
      className={cn(
        "board-tile inline-flex shrink-0 items-center justify-center font-heading leading-none font-bold tabular-nums",
        size === "lg" &&
          "min-w-[5.6ch] px-2.5 pt-1.5 pb-1 text-[2rem] sm:pt-2 sm:pb-1.5 sm:text-[3.25rem]",
        size === "md" &&
          "min-w-[5.4ch] px-2 pt-1 pb-0.5 text-[1.5rem] sm:pt-1.5 sm:pb-1 sm:text-[2rem]",
        size === "sm" && "min-w-[5.2ch] px-1.5 pt-1 pb-0.5 text-fs-5",
      )}
    >
      {struck ? (
        <s>
          <FormattedTime value={time} />
        </s>
      ) : (
        <FormattedTime value={time} />
      )}
    </span>
  );
}

export interface EntryLabels {
  badge: WeekDaysLabels["badge"];
  language: WeekDaysLabels["language"];
  originalTime: WeekDaysLabels["originalTime"];
  /** Written under the next service ("a következő"). */
  next?: string;
  /** Written under a service in progress ("Most zajlik"). */
  inProgress?: string;
}

/** The state a service's tile shows; `next` only when it is the next one and nothing else applies. */
export function tileState(service: Service, options: { next?: boolean; past?: boolean } = {}) {
  const badge = exceptionBadge(service.status);
  if (badge) return badge;
  if (options.next) return "next";
  if (options.past) return "past";
  return "regular";
}

/**
 * One service on the board: its time tile, then the place (or the type when there is one place),
 * the type, a language note, the exception word with its reason, and the regular time it replaces.
 */
export function BoardEntry({
  service,
  place,
  serviceTypes,
  labels,
  size = "md",
  next = false,
  past = false,
  inProgress = false,
  dateLabel,
  compactReason = false,
  testId = "board-entry",
}: {
  service: Service;
  place: string | null | undefined;
  serviceTypes: readonly ServiceTypeOption[];
  labels: EntryLabels;
  size?: "lg" | "md" | "sm";
  next?: boolean;
  past?: boolean;
  inProgress?: boolean;
  /** Shown before the exception word on change rails (`dec. 8.`). */
  dateLabel?: ReactNode;
  /**
   * On phones, set the reason on one line that unfolds on tap (a `<details>`, so it works without
   * JavaScript), so a list of changes keeps the board within one screen. From `sm` it is whole.
   */
  compactReason?: boolean;
  testId?: string;
}) {
  const state = tileState(service, { next, past });
  const badge = exceptionBadge(service.status);
  const cancelled = service.status === "cancelled";
  const movedFrom =
    service.status === "modified" && service.original && service.original.time !== service.time
      ? service.original.time
      : null;
  const typeLabel = serviceTypeLabel(service.serviceType, serviceTypes);
  const notes: ReactNode[] = [
    service.language !== DEFAULT_LANGUAGE ? (
      <span key="language" data-badge="language">
        {capitalize(labels.language(service.language))}
      </span>
    ) : null,
    next && labels.next ? labels.next : null,
    inProgress && labels.inProgress ? labels.inProgress : null,
  ].filter((n): n is NonNullable<typeof n> => !!n);

  const noteLine =
    place || notes.length > 0 || movedFrom ? (
      <>
        {place ? typeLabel : null}
        {place && notes.length > 0 ? " · " : null}
        {notes.flatMap((note, i) => (i === 0 ? [note] : [" · ", note]))}
        {movedFrom ? (
          <>
            {place || notes.length > 0 ? " · " : null}
            <s>{labels.originalTime(formatTime(movedFrom))}</s>
          </>
        ) : null}
      </>
    ) : null;

  return (
    <li
      data-service-status={service.status}
      data-past={past ? "true" : undefined}
      data-testid={testId}
      className={cn(
        "flex min-w-0 items-center gap-3 sm:gap-4",
        size === "lg" ? "sm:min-w-[22rem]" : "sm:min-w-[19rem]",
        past && "opacity-70",
      )}
    >
      <TimeTile time={service.time} state={state} size={size} />
      <span className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 font-heading leading-tight">
        {badge ? (
          <span className="flex gap-1 text-fs-2 font-semibold tracking-[0.06em] text-board-mark uppercase">
            {badge === "added" ? <span aria-hidden="true">+</span> : null}
            {dateLabel ? <span>{dateLabel} ·</span> : null}
            <span data-badge="exception">{labels.badge(badge)}</span>
          </span>
        ) : null}
        <span
          className={cn(
            "font-medium text-pretty",
            size === "lg" ? "text-fs-4" : "text-fs-3",
            cancelled && "line-through decoration-2",
          )}
        >
          {place ?? typeLabel}
        </span>
        {service.reason && compactReason ? (
          // On phones the type line and the reason share one line (the reason clamped), and a tap
          // unfolds it, so a list of changes stays within one screen. From `sm` both are whole.
          <details
            className="group/reason min-w-0 text-fs-2 text-board-muted"
            data-testid="board-reason"
          >
            <summary className="flex min-w-0 cursor-pointer list-none gap-1.5 group-open/reason:flex-wrap sm:grid sm:gap-0.5 [&::-webkit-details-marker]:hidden">
              {noteLine ? <span className="shrink-0 sm:shrink">{noteLine}</span> : null}
              <span className="min-w-0 truncate group-open/reason:whitespace-normal sm:whitespace-normal">
                {noteLine ? (
                  <span aria-hidden="true" className="sm:hidden">
                    {"· "}
                  </span>
                ) : null}
                {service.reason}
              </span>
            </summary>
          </details>
        ) : (
          <>
            {noteLine ? <span className="text-fs-2 text-board-muted">{noteLine}</span> : null}
            {service.reason ? (
              <span className="text-fs-2 text-board-muted">{service.reason}</span>
            ) : null}
          </>
        )}
      </span>
    </li>
  );
}

/** A rail of the board: a day label at the left (above on phones), the entries beside it. */
export function BoardRail({
  label,
  sub,
  children,
  current = false,
  testId,
  date,
}: {
  label: ReactNode;
  sub?: ReactNode;
  children: ReactNode;
  current?: boolean;
  testId?: string;
  date?: string;
}) {
  return (
    <li
      data-testid={testId}
      data-date={date}
      aria-current={current ? "date" : undefined}
      className="grid gap-2 border-t border-board-rail py-2 sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:items-center sm:gap-6 sm:py-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 font-heading leading-tight sm:block">
        <h3 className="text-fs-4 font-semibold tracking-[0.06em] uppercase">{label}</h3>
        {sub ? (
          <p className="text-fs-2 font-medium tracking-[0.04em] text-board-muted uppercase">
            {sub}
          </p>
        ) : null}
      </div>
      {children}
    </li>
  );
}

export function BoardEntries({ children }: { children: ReactNode }) {
  return (
    <ul className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-8 sm:gap-y-4">
      {children}
    </ul>
  );
}

/**
 * A whole week as board rails (the home's unfolded week and the service schedule): one rail per
 * day, today marked, past services dimmed, the day's liturgical name under the weekday.
 */
export function BoardWeek({
  days,
  locations,
  showLocation,
  serviceTypes,
  today,
  now,
  labels,
  nextServiceId,
}: {
  days: readonly ScheduleDay[];
  locations: readonly Location[];
  showLocation: boolean;
  serviceTypes: readonly ServiceTypeOption[];
  today: string;
  /** The current instant (epoch ms), for dimming past services. */
  now: number;
  labels: EntryLabels & { today: string; noServices: string };
  /** The service ringed as the next one, if it is in this week. */
  nextServiceId?: string | null;
}) {
  const locationName = new Map(locations.map((l) => [l.id, l.name]));
  return (
    <ol className="board-week" data-testid="schedule-days">
      {days.map((day) => {
        const isToday = day.date === today;
        const { liturgicalDayName, publicHolidayName } = day.dayContext;
        const context = [liturgicalDayName, publicHolidayName].filter(
          (name, i, all): name is string => !!name && all.indexOf(name) === i,
        );
        return (
          <BoardRail
            key={day.date}
            date={day.date}
            current={isToday}
            label={
              <>
                {weekdayName(day.date, { capitalize: true })}
                <span className="sr-only">, </span>
                {isToday ? (
                  <span className="ml-2 align-[0.1em] text-fs-1 tracking-[0.08em] text-board-mark">
                    {labels.today}
                  </span>
                ) : null}
              </>
            }
            sub={
              <>
                <FormattedDate value={day.date} format="monthDay" />
                {context.length > 0 ? (
                  <span className="block tracking-normal normal-case">{context.join(" · ")}</span>
                ) : null}
              </>
            }
          >
            {day.services.length === 0 ? (
              <p className="font-heading text-fs-3 text-board-muted">{labels.noServices}</p>
            ) : (
              <BoardEntries>
                {day.services.map((service) => (
                  <BoardEntry
                    key={service.id}
                    service={service}
                    place={showLocation ? locationName.get(service.locationId) : null}
                    serviceTypes={serviceTypes}
                    labels={labels}
                    size="md"
                    next={service.id === nextServiceId}
                    past={Date.parse(service.endsAt) < now}
                  />
                ))}
              </BoardEntries>
            )}
          </BoardRail>
        );
      })}
    </ol>
  );
}
