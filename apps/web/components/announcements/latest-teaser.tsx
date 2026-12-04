import type { ReactNode } from "react";
import { ButtonLink, SectionHeading } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { announcementWeek, announcementsHref, teaserLines } from "@/lib/announcements/view";
import { termRoutePath } from "@/lib/term-routes";
import { getLatestAnnouncement, getPublicAnnouncementSite } from "@/server/public-announcements";
import { getRequestRepositories } from "@/server/repositories";
import { publicThemeStructure } from "@/server/public-theme";
import { getSiteHref } from "@/server/site-base";

/** Lines of the latest announcement the teaser shows. */
const TEASER_LINES = 3;
/** Lines of the sheet and earlier Sundays shown on a Tábla home. */
const BOARD_LINES = 5;
const EARLIER_SHOWN = 5;

/**
 * Home-page card of the latest weekly announcement (SDD §7.1 *Heti hirdetések*, D-14 AC1): the
 * week, its first items and links to the full page (one click) and to the PDF. Renders nothing
 * while the church has no published announcement or the module is off, or `empty` when given (the
 * home page's empty state, D-10).
 */
export async function LatestAnnouncementTeaser({ empty }: { empty?: ReactNode } = {}) {
  const latest = await getLatestAnnouncement();
  if (latest === null) return empty ?? null;
  const [t, siteHref, structure] = await Promise.all([
    getT("public.announcements"),
    getSiteHref(),
    publicThemeStructure(),
  ]);
  // The sheet (this Sunday's lines and the earlier Sundays) serves both redesigned themes.
  const board = structure !== "default";
  const { announcement, file, config } = latest;
  const week = announcementWeek(announcement.weekSunday, config.calendarFamily);
  const href = siteHref(termRoutePath(t, "announcementsSection"));
  const lines = teaserLines(announcement.body, TEASER_LINES);

  if (board) {
    // Tábla: the home shows the sheet itself (this Sunday's lines) as the main column, with the
    // earlier Sundays beside it, as on the announcements page.
    const site = await getPublicAnnouncementSite();
    const repos = await getRequestRepositories();
    const earlier =
      site === null
        ? []
        : (await repos.announcements.list(site.ctx, { pageSize: EARLIER_SHOWN + 1 })).items
            .filter((a) => a.id !== announcement.id)
            .slice(0, EARLIER_SHOWN);
    const sheetLines = teaserLines(announcement.body, BOARD_LINES);
    return (
      <section
        aria-labelledby="home-announcements"
        className="grid gap-10 lg:grid-cols-[minmax(0,var(--measure))_minmax(0,1fr)] lg:gap-20"
        data-testid="announcements-teaser"
      >
        <div className="flex min-w-0 flex-col gap-4">
          <SectionHeading
            id="home-announcements"
            title={t("teaserTitle")}
            action={
              <span className="font-heading text-fs-3 text-muted">
                {week.liturgicalName ? `${week.liturgicalName} · ` : null}
                {week.range}
              </span>
            }
          />
          {sheetLines.length > 0 ? (
            <ol className="sheet-list font-body text-fs-4 leading-relaxed">
              {sheetLines.map((line, i) => (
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
        </div>
        {earlier.length > 0 ? (
          <aside aria-labelledby="home-earlier" className="min-w-0 self-start lg:max-w-sm">
            <h3
              id="home-earlier"
              className="border-b-2 border-text pb-2 font-heading text-fs-4 font-semibold tracking-[0.04em] uppercase"
            >
              {t("earlierTitle")}
            </h3>
            <ol className="grid">
              {earlier.map((item) => {
                const w = announcementWeek(item.weekSunday, config.calendarFamily);
                return (
                  <li key={item.id} className="border-b border-border">
                    <a
                      href={announcementsHref(href, { week: item.weekSunday })}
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
          </aside>
        ) : null}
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
