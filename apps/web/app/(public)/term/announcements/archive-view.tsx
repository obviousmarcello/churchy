import type { Announcement, ListPage } from "@churchy/contracts";
import type { LiturgicalFamily } from "@churchy/calendar";
import { Badge, Breadcrumbs } from "@churchy/ui";
import { ThemedPageTitle } from "@/components/public/themed-page-title";
import { LINK_CLASS } from "@/components/events/event-parts";
import { getT } from "@/i18n/server";
import { getSiteHref } from "@/server/site-base";
import { announcementWeek, announcementsHref, archiveByYear } from "@/lib/announcements/view";

/**
 * The archive (`?nezet=archivum`): every published week, newest first, grouped by year, with the
 * Sunday's date and liturgical name; paged by {@link ARCHIVE_PAGE_SIZE}.
 */
export async function ArchiveView({
  basePath,
  list,
  latestId,
  family,
  board = false,
}: {
  basePath: string;
  list: ListPage<Announcement>;
  latestId: string | null;
  family: LiturgicalFamily;
  /** Tábla: the title is on the board and the marks are written, not pills. */
  board?: boolean;
  church?: string;
}) {
  const t = await getT("public.announcements");
  const [chrome, siteHref] = await Promise.all([getT("public.chrome"), getSiteHref()]);
  const groups = archiveByYear(list.items);
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));

  return (
    <section aria-labelledby="archive-heading" data-testid="announcements-archive">
      {board ? (
        <>
          <ThemedPageTitle
            id="archive-heading"
            title={t("archiveTitle")}
            lead={t("archiveLead")}
            offset="8"
            crumbs={
              <Breadcrumbs
                label={chrome("breadcrumbs")}
                items={[
                  { label: chrome("home"), href: siteHref("/") },
                  { label: t.term("announcementsSection").nom, href: basePath },
                  { label: t("archiveTitle") },
                ]}
                className="print:hidden"
              />
            }
          />
          <p className="mt-6 mb-2 print:hidden">
            <a href={basePath} className={LINK_CLASS}>
              <span aria-hidden="true">‹ </span>
              {t("toLatest")}
            </a>
          </p>
        </>
      ) : (
        <>
          <h1
            id="archive-heading"
            className="font-heading text-page-title [font-weight:var(--fw-heading)] tracking-(--heading-tracking) text-balance text-primary print:text-[20pt]"
          >
            {t("archiveTitle")}
          </h1>
          <p className="mt-2 text-fs-3 text-muted">{t("archiveLead")}</p>
          <p className="mt-4 print:hidden">
            <a href={basePath} className={LINK_CLASS}>
              <span aria-hidden="true">‹ </span>
              {t("toLatest")}
            </a>
          </p>
        </>
      )}

      {groups.length === 0 ? (
        <p className="mt-8 text-fs-4 text-muted">{t("archiveEmpty")}</p>
      ) : (
        groups.map((group) => (
          <section
            key={group.year}
            aria-labelledby={`archive-${group.year}`}
            className="mt-8 flex flex-col gap-3"
          >
            <h2
              id={`archive-${group.year}`}
              className="border-b-2 border-border pb-2 font-heading text-fs-5 font-bold text-primary"
            >
              {group.year}
            </h2>
            <ol className={board ? "grid" : "flex flex-col gap-2"}>
              {group.items.map((item) => {
                const week = announcementWeek(item.weekSunday, family);
                return (
                  <li
                    key={item.id}
                    data-testid="archive-week"
                    data-week={item.weekSunday}
                    className={
                      board
                        ? "flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border py-2.5 text-fs-4"
                        : "flex flex-wrap items-baseline gap-x-3 gap-y-1 text-fs-4"
                    }
                  >
                    <a
                      href={announcementsHref(basePath, { week: item.weekSunday })}
                      className={LINK_CLASS}
                    >
                      {week.liturgicalName === null || board
                        ? week.dateLabel
                        : t("archiveItem", { date: week.dateLabel, day: week.liturgicalName })}
                      {board && week.liturgicalName !== null ? (
                        <span className="ml-3 inline-block text-fs-3 font-normal text-muted">
                          {week.liturgicalName}
                        </span>
                      ) : null}
                    </a>
                    {board ? null : <span className="text-fs-2 text-muted">{week.range}</span>}
                    {item.id === latestId ? (
                      board ? (
                        <span
                          data-latest=""
                          className="inline-flex items-center gap-1.5 font-heading text-fs-2 font-semibold"
                        >
                          <span aria-hidden="true" className="size-2 bg-marker" />
                          {t("latest")}
                        </span>
                      ) : (
                        <Badge tone="primary">{t("latest")}</Badge>
                      )
                    ) : null}
                    {item.pdfMediaId !== null ? (
                      board ? (
                        <span className="font-heading text-fs-2 text-muted">{t("withPdf")}</span>
                      ) : (
                        <Badge>{t("withPdf")}</Badge>
                      )
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>
        ))
      )}

      {pages > 1 ? (
        <nav aria-label={t("archivePages")} className="mt-8 print:hidden">
          <ul className="flex flex-wrap justify-between gap-4 text-fs-3 font-semibold">
            <li>
              {list.page > 1 ? (
                <a
                  href={announcementsHref(basePath, { archive: true, page: list.page - 1 })}
                  rel="prev"
                  className={LINK_CLASS}
                >
                  <span aria-hidden="true">← </span>
                  {t("archiveNewer")}
                </a>
              ) : null}
            </li>
            <li>
              {list.page < pages ? (
                <a
                  href={announcementsHref(basePath, { archive: true, page: list.page + 1 })}
                  rel="next"
                  className={LINK_CLASS}
                >
                  {t("archiveOlder")}
                  <span aria-hidden="true"> →</span>
                </a>
              ) : null}
            </li>
          </ul>
        </nav>
      ) : null}
    </section>
  );
}
