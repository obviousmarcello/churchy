import type { ReactNode } from "react";
import { formatTime } from "@churchy/hu";
import type { Service } from "@churchy/schedule";
import { FormattedTime, cn } from "@churchy/ui";
import type { WeekDaysLabels } from "@/components/schedule/week-days";
import {
  DEFAULT_LANGUAGE,
  capitalize,
  exceptionBadge,
  serviceTypeLabel,
  type ServiceTypeOption,
} from "@/lib/service-schedule/view";

/**
 * Újság's service listing (theme B): a timetable as a newspaper prints one. The time is mono and
 * heavy, the name of the service is the grotesque, the facts (place, language) are mono capitals.
 * A change is written as a word in mono capitals in the spot colour, with the original time struck
 * in ink; the state is always a word, never a colour or a chip.
 */
export interface ListingLabels {
  badge: WeekDaysLabels["badge"];
  language: WeekDaysLabels["language"];
  originalTime: WeekDaysLabels["originalTime"];
  /** Written beside the next service ("a következő"). */
  next?: string;
  /** Written beside a service in progress ("Most zajlik"). */
  inProgress?: string;
}

export function ListingEntry({
  service,
  place,
  serviceTypes,
  labels,
  next = false,
  past = false,
  inProgress = false,
  dateLabel,
  testId = "listing-entry",
  large = false,
}: {
  service: Service;
  place: string | null | undefined;
  serviceTypes: readonly ServiceTypeOption[];
  labels: ListingLabels;
  next?: boolean;
  past?: boolean;
  inProgress?: boolean;
  /** Shown before the exception word on a list of changes (`dec. 8.`). */
  dateLabel?: ReactNode;
  testId?: string;
  large?: boolean;
}) {
  const badge = exceptionBadge(service.status);
  const cancelled = service.status === "cancelled";
  const movedFrom =
    service.status === "modified" && service.original && service.original.time !== service.time
      ? service.original.time
      : null;
  const name = service.title ?? serviceTypeLabel(service.serviceType, serviceTypes);
  const facts: ReactNode[] = [
    place ? <span key="place">{place}</span> : null,
    service.language !== DEFAULT_LANGUAGE ? (
      <span key="language" data-badge="language">
        {capitalize(labels.language(service.language))}
      </span>
    ) : null,
    next && labels.next ? <span key="next">{labels.next}</span> : null,
    inProgress && labels.inProgress ? <span key="live">{labels.inProgress}</span> : null,
  ].filter((n): n is NonNullable<typeof n> => !!n);

  return (
    <li
      data-service-status={service.status}
      data-past={past ? "true" : undefined}
      data-next={next ? "true" : undefined}
      data-testid={testId}
      className={cn(
        "grid grid-cols-[5rem_minmax(0,1fr)] items-baseline gap-x-3 sm:grid-cols-[6.5rem_minmax(0,1fr)]",
        past && "opacity-70",
      )}
    >
      <span
        className={cn(
          "font-mono leading-none font-semibold tabular-nums",
          large ? "text-[1.25rem] sm:text-[1.75rem]" : "text-[1.125rem] sm:text-[1.375rem]",
          next && "bulletin-today",
        )}
      >
        {cancelled ? (
          <s>
            <FormattedTime value={service.time} />
          </s>
        ) : (
          <FormattedTime value={service.time} />
        )}
      </span>
      <span className="grid min-w-0 gap-0.5">
        <span
          className={cn(
            "leading-tight font-bold text-pretty",
            large ? "text-fs-5" : "text-fs-4",
            cancelled && "line-through decoration-2",
          )}
        >
          {name}
        </span>
        {facts.length > 0 ? (
          <span className="font-mono text-[0.75rem] leading-snug text-muted uppercase">
            {facts.flatMap((fact, i) => (i === 0 ? [fact] : [" · ", fact]))}
          </span>
        ) : null}
        {badge ? (
          <span className="font-mono text-[0.75rem] leading-snug font-semibold text-spot-text uppercase">
            {badge === "added" ? <span aria-hidden="true">+ </span> : null}
            {dateLabel ? <span>{dateLabel} · </span> : null}
            <span data-badge="exception">{labels.badge(badge)}</span>
            {movedFrom ? (
              <>
                {" "}
                <s className="text-ink">{labels.originalTime(formatTime(movedFrom))}</s>
              </>
            ) : null}
          </span>
        ) : null}
        {service.reason ? (
          <span className="line-clamp-2 text-fs-2 text-muted">{service.reason}</span>
        ) : null}
      </span>
    </li>
  );
}

/**
 * One day of a listing: the weekday as a heavy line with the date in mono under it on the left
 * (today has a spot bar under the weekday), the services beside it, a 1.5 px rule above.
 */
export function ListingDay({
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
      className="grid gap-3 border-t-[1.5px] border-ink py-4 break-inside-avoid sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-8 sm:py-5"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 sm:grid sm:content-start sm:gap-1">
        <h3 className="text-fs-5 leading-none font-extrabold tracking-[-0.02em]">
          <span className={cn(current && "bulletin-today")}>{label}</span>
        </h3>
        {sub ? (
          <p className="font-mono text-[0.75rem] leading-snug text-muted uppercase">{sub}</p>
        ) : null}
      </div>
      {children}
    </li>
  );
}

export function ListingEntries({ children }: { children: ReactNode }) {
  return <ul className="grid gap-3.5">{children}</ul>;
}
