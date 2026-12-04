import type { Announcement, Ctx } from "@churchy/contracts";
import type { LiturgicalFamily } from "@churchy/calendar";
import { Alert, ButtonLink } from "@churchy/ui";
import { PrintButton } from "@/components/announcements/print-button";
import { RichBody } from "@/components/announcements/rich-body";
import { LINK_CLASS } from "@/components/events/event-parts";
import { ThemedPageTitle } from "@/components/public/themed-page-title";
import { getT } from "@/i18n/server";
import {
  announcementHeading,
  announcementWeek,
  announcementsHref,
  neighbours,
} from "@/lib/announcements/view";
import { announcementFile } from "@/server/public-announcements";
import { publicThemeStructure } from "@/server/public-theme";

/** Earlier Sundays listed beside the sheet; the rest are one link away in the archive. */
const EARLIER_SHOWN = 8;

/**
 * One week of announcements on a Tábla site: the board carries the heading, the week and the
 * navigation; below it, on the light ground, the sheet is a calm numbered reading column and the
 * earlier Sundays stand behind it as a quiet list, newest first (chronology as depth).
 */
export async function BoardWeekView({
  basePath,
  ctx,
  church,
  announcement,
  sunday,
  latestId,
  items,
  family,
}: {
  basePath: string;
  ctx: Ctx;
  church: string;
  announcement: Announcement | null;
  sunday: string | null;
  latestId: string | null;
  items: readonly Announcement[];
  family: LiturgicalFamily;
}) {
  const t = await getT("public.announcements");
  // Újság: the masthead already names the church, so the title carries no church line; the name
  // stays in the page for assistive technology.
  const bulletin = (await publicThemeStructure()) === "bulletin";
  const churchLine = bulletin ? (
    <span className="sr-only" data-testid="announcements-church">
      {church}
    </span>
  ) : (
    <span data-testid="announcements-church">{church}</span>
  );
  const titleLead = bulletin ? undefined : churchLine;

  if (sunday === null) {
    return (
      <>
        {bulletin ? churchLine : null}
        <ThemedPageTitle title={t.term("announcementsSection").nom} lead={titleLead} offset="8" />
        <p
          className="max-w-(--measure) font-body text-fs-4 text-muted"
          data-testid="announcements-empty"
        >
          {t("empty")}
        </p>
      </>
    );
  }

  const week = announcementWeek(sunday, family);
  const { older, newer } = neighbours(items, sunday);
  const isLatest = announcement !== null && announcement.id === latestId;
  const file = await announcementFile(ctx, announcement);
  const earlier = [...items]
    .filter((a) => a.weekSunday !== sunday)
    .sort((a, b) => (a.weekSunday < b.weekSunday ? 1 : -1))
    .slice(0, EARLIER_SHOWN);

  return (
    <article aria-labelledby="announcement-heading" data-testid="announcement" data-week={sunday}>
      {bulletin ? churchLine : null}
      <ThemedPageTitle
        id="announcement-heading"
        titleTestId="announcement-heading"
        title={announcementHeading(sunday, family, t)}
        lead={titleLead}
        offset="8"
        meta={
          <p
            className="flex flex-wrap items-center gap-x-4 gap-y-1 font-heading text-fs-3 font-medium"
            data-testid="announcement-week"
          >
            <span>{t("weekRange", { range: week.range })}</span>
            {isLatest ? (
              <span
                className="inline-flex items-center gap-2 font-semibold tracking-[0.06em] uppercase print:hidden"
                data-testid="announcement-latest"
              >
                <span aria-hidden="true" className="size-2.5 bg-marker" />
                {t("latest")}
              </span>
            ) : null}
          </p>
        }
      >
        <nav aria-label={t("weekNavigation")} className="print:hidden">
          <ul className="flex flex-wrap items-center gap-2" data-testid="announcement-nav">
            <li>
              {older ? (
                <ButtonLink
                  variant="secondary"
                  size="sm"
                  rel="prev"
                  href={announcementsHref(basePath, { week: older.weekSunday })}
                >
                  <span aria-hidden="true">‹</span> {t("previousWeek")}
                </ButtonLink>
              ) : null}
            </li>
            <li>
              <ButtonLink
                variant="secondary"
                size="sm"
                href={announcementsHref(basePath, { archive: true })}
              >
                {t("archive")}
              </ButtonLink>
            </li>
            <li>
              {newer ? (
                <ButtonLink
                  variant="secondary"
                  size="sm"
                  rel="next"
                  href={announcementsHref(basePath, { week: newer.weekSunday })}
                >
                  {t("nextWeek")} <span aria-hidden="true">›</span>
                </ButtonLink>
              ) : null}
            </li>
            {!isLatest && latestId !== null ? (
              <li>
                <a
                  href={basePath}
                  className="ms-2 font-heading font-semibold text-board-text underline decoration-marker decoration-2 underline-offset-[0.4em]"
                >
                  {t("toLatest")}
                </a>
              </li>
            ) : null}
            {announcement !== null ? (
              <li className="ms-auto">
                <PrintButton label={t("print")} />
              </li>
            ) : null}
          </ul>
        </nav>
      </ThemedPageTitle>

      <div className="grid gap-12 pt-10 lg:grid-cols-[minmax(0,var(--measure))_minmax(0,1fr)] lg:gap-20 print:block print:pt-0">
        <div className="min-w-0">
          {announcement === null ? (
            <div className="max-w-prose">
              <Alert tone="info">
                <p data-testid="announcement-missing">{t("weekMissing", { range: week.range })}</p>
              </Alert>
            </div>
          ) : (
            <>
              {announcement.body !== null ? (
                <RichBody
                  doc={announcement.body}
                  numbered
                  className="flex flex-col gap-5 font-body text-fs-4 leading-relaxed print:gap-2 print:text-[11pt]"
                />
              ) : null}
              {file !== null ? (
                <section
                  aria-labelledby="announcement-attachment"
                  className="mt-10 grid gap-2 border-t-2 border-text pt-5 print:hidden"
                  data-testid="announcement-attachment"
                >
                  <h2
                    id="announcement-attachment"
                    className="font-heading text-fs-4 font-semibold tracking-[0.04em] uppercase"
                  >
                    {t("attachmentTitle")}
                  </h2>
                  <p className="text-fs-3">
                    <span className="font-semibold">{file.filename}</span>{" "}
                    <span className="text-muted">({t("pdfMeta", { size: file.kilobytes })})</span>
                  </p>
                  <ul className="mt-2 flex flex-wrap items-center gap-4">
                    <li>
                      <ButtonLink
                        href={file.href}
                        download={file.filename}
                        size="sm"
                        data-testid="announcement-pdf-download"
                      >
                        {t("downloadPdf")}
                      </ButtonLink>
                    </li>
                    <li>
                      <a
                        href={file.href}
                        className={LINK_CLASS}
                        data-testid="announcement-pdf-open"
                      >
                        {t("openPdf")}
                      </a>
                    </li>
                  </ul>
                </section>
              ) : null}
            </>
          )}
        </div>

        {earlier.length > 0 ? (
          <aside
            aria-labelledby="announcement-earlier"
            className="min-w-0 self-start lg:max-w-sm print:hidden"
            data-testid="announcement-earlier"
          >
            <h2
              id="announcement-earlier"
              className="border-b-2 border-text pb-2 font-heading text-fs-4 font-semibold tracking-[0.04em] uppercase"
            >
              {t("earlierTitle")}
            </h2>
            <ol className="grid">
              {earlier.map((item) => {
                const w = announcementWeek(item.weekSunday, family);
                return (
                  <li key={item.id} className="border-b border-border">
                    <a
                      href={announcementsHref(basePath, { week: item.weekSunday })}
                      data-week={item.weekSunday}
                      className="grid min-h-11 gap-0.5 py-2.5 text-text no-underline hover:underline"
                    >
                      <span className="font-heading text-fs-3 font-semibold">{w.dateLabel}</span>
                      {w.liturgicalName ? (
                        <span className="text-fs-2 text-muted">{w.liturgicalName}</span>
                      ) : null}
                    </a>
                  </li>
                );
              })}
            </ol>
            <p className="pt-3">
              <a href={announcementsHref(basePath, { archive: true })} className={LINK_CLASS}>
                {t("archive")}
              </a>
            </p>
          </aside>
        ) : null}
      </div>
    </article>
  );
}
