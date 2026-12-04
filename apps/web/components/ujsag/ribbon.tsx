import { weekdayName } from "@churchy/hu";
import { ArrowRightIcon, FormattedTime } from "@churchy/ui";
import { getT } from "@/i18n/server";
import type { RibbonGroup, RibbonService } from "@/lib/ujsag/ribbon";
import { termRoutePath } from "@/lib/term-routes";
import { getServiceRibbon } from "@/server/public-ribbon";
import { getSiteHref } from "@/server/site-base";

/**
 * The service ribbon of Újság (theme B): a full-width ink band above the masthead, on every page,
 * naming what is left of today and the next Sunday in mono, and linking the full schedule. It is
 * the answer to "when is the next service?" (G2) before anything else is read. Plain text and a
 * link: it works without JavaScript and sets nothing.
 */
export async function ServiceRibbon() {
  const [groups, t, home, siteHref] = await Promise.all([
    getServiceRibbon(),
    getT("public.bulletin"),
    getT("public.home"),
    getSiteHref(),
  ]);
  if (groups === null) return null;
  const href = siteHref(termRoutePath(home, "serviceSchedule"));
  const dayLabel = (group: RibbonGroup) =>
    group.kind === "today"
      ? t("today")
      : group.kind === "tomorrow"
        ? t("tomorrow")
        : weekdayName(group.weekday);

  return (
    <div
      data-ribbon=""
      data-testid="service-ribbon"
      className="bg-ink font-mono text-[0.75rem] leading-snug text-paper sm:text-[0.875rem]"
    >
      <div className="mx-auto flex w-full max-w-(--content-max) items-start gap-x-10 px-(--gutter) py-1 sm:items-center sm:py-0">
        <ul
          aria-label={t("ribbonLabel")}
          className="flex min-w-0 flex-1 flex-col gap-x-10 sm:min-h-[2.875rem] sm:flex-row sm:flex-wrap sm:items-center sm:py-1"
        >
          {groups.map((group) => (
            <li
              key={group.date}
              data-testid="ribbon-group"
              data-date={group.date}
              className="py-1 sm:py-0.5"
            >
              <span className="font-semibold tracking-[0.02em] text-spot-on-ink uppercase">
                {dayLabel(group)}
              </span>{" "}
              {group.services.map((service, i) => (
                <RibbonEntry
                  key={service.id}
                  service={service}
                  first={i === 0}
                  labels={{
                    cancelled: t("cancelled"),
                    modified: t("modified"),
                    added: t("added"),
                  }}
                />
              ))}
              {group.more > 0 ? <span>{t("moreServices", { count: group.more })}</span> : null}
            </li>
          ))}
        </ul>
        <a
          href={href}
          data-testid="ribbon-all"
          className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap text-paper underline decoration-spot-on-ink decoration-2 underline-offset-[0.35em] hover:decoration-4 sm:mr-0"
        >
          <span className="max-sm:sr-only">{home("fullSchedule")}</span>
          <ArrowRightIcon className="size-4" />
        </a>
      </div>
    </div>
  );
}

function RibbonEntry({
  service,
  first,
  labels,
}: {
  service: RibbonService;
  first: boolean;
  labels: { cancelled: string; modified: string; added: string };
}) {
  const state =
    service.status === "cancelled"
      ? labels.cancelled
      : service.status === "modified"
        ? labels.modified
        : service.status === "added"
          ? labels.added
          : null;
  return (
    <>
      {first ? null : <span aria-hidden="true"> · </span>}
      <span data-service-status={service.status}>
        {service.status === "cancelled" ? (
          <s>
            <FormattedTime value={service.time} />
          </s>
        ) : (
          <FormattedTime value={service.time} />
        )}{" "}
        {service.originalTime ? (
          <>
            <s>
              <FormattedTime value={service.originalTime} />
            </s>{" "}
          </>
        ) : null}
        {service.label}
        {state ? (
          <>
            {" "}
            <span data-badge="exception" className="font-semibold text-spot-on-ink uppercase">
              {state}
            </span>
          </>
        ) : null}
      </span>
    </>
  );
}
