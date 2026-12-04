import type { ReactNode } from "react";
import { ButtonLink, SectionHeading } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { announcementWeek, teaserLines } from "@/lib/announcements/view";
import { termRoutePath } from "@/lib/term-routes";
import { getLatestAnnouncement } from "@/server/public-announcements";
import { isBoardSite } from "@/server/public-theme";
import { getSiteHref } from "@/server/site-base";

/** Lines of the latest announcement the teaser shows. */
const TEASER_LINES = 3;

/**
 * Home-page card of the latest weekly announcement (SDD §7.1 *Heti hirdetések*, D-14 AC1): the
 * week, its first items and links to the full page (one click) and to the PDF. Renders nothing
 * while the church has no published announcement or the module is off, or `empty` when given (the
 * home page's empty state, D-10).
 */
export async function LatestAnnouncementTeaser({ empty }: { empty?: ReactNode } = {}) {
  const latest = await getLatestAnnouncement();
  if (latest === null) return empty ?? null;
  const [t, siteHref, board] = await Promise.all([
    getT("public.announcements"),
    getSiteHref(),
    isBoardSite(),
  ]);
  const { announcement, file, config } = latest;
  const week = announcementWeek(announcement.weekSunday, config.calendarFamily);
  const href = siteHref(termRoutePath(t, "announcementsSection"));
  const lines = teaserLines(announcement.body, TEASER_LINES);

  if (board) {
    // Tábla: the home shows the sheet itself (this Sunday's first lines), not a card about it.
    return (
      <section
        aria-labelledby="home-announcements"
        className="flex flex-col gap-4 border-t-2 border-text pt-4"
        data-testid="announcements-teaser"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2
            id="home-announcements"
            className="font-heading text-fs-5 font-semibold tracking-[0.04em] uppercase"
          >
            {t("teaserTitle")}
          </h2>
          <p className="font-heading text-fs-3 text-muted">
            {week.liturgicalName ? `${week.liturgicalName} · ` : null}
            {week.range}
          </p>
        </div>
        {lines.length > 0 ? (
          <ol className="sheet-list font-body text-fs-3">
            {lines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        ) : null}
        <p className="flex flex-wrap items-center gap-x-6 gap-y-1 font-heading text-fs-3 font-semibold">
          <a
            href={href}
            data-testid="announcements-teaser-read"
            className="inline-flex min-h-11 items-center text-text underline decoration-marker decoration-2 underline-offset-[0.4em]"
          >
            {t("teaserRead")}
          </a>
          {file !== null ? (
            <a
              href={file.href}
              download={file.filename}
              className="inline-flex min-h-11 items-center text-text underline underline-offset-4"
            >
              {t("teaserPdf")}
            </a>
          ) : null}
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="home-announcements"
      className="flex flex-col gap-4 rounded-card bg-surface-tint p-5 sm:p-7"
      data-testid="announcements-teaser"
    >
      <SectionHeading
        id="home-announcements"
        title={t("teaserTitle")}
        eyebrow={week.liturgicalName ?? undefined}
        action={<span className="text-fs-3 text-muted">{week.range}</span>}
      />
      {lines.length > 0 ? (
        <ul className="flex list-disc flex-col gap-2 ps-5 text-fs-3 marker:text-accent-text">
          {lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <ButtonLink href={href} variant="outline" size="sm" data-testid="announcements-teaser-read">
          {t("teaserRead")}
        </ButtonLink>
        {file !== null ? (
          <ButtonLink href={file.href} download={file.filename} variant="ghost" size="sm">
            {t("teaserPdf")}
          </ButtonLink>
        ) : null}
      </div>
    </section>
  );
}
