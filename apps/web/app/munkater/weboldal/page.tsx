import Link from "next/link";
import { Alert, Badge, ButtonLink, FormattedDate, FormattedTime } from "@churchy/ui";
import { formatDateLong } from "@churchy/hu";
import { AdminPage } from "@/components/admin";
import { DataTable } from "@/components/admin/data-table";
import { getT } from "@/i18n/server";
import { ONBOARDING_STEPS, type DashboardWarning } from "@/lib/admin/warnings";
import { getAdminSections } from "@/server/admin";
import { loadDashboard, type DraftRow, type UpcomingEvent } from "@/server/admin-dashboard";
import { requireWebsiteEditing } from "@/server/public-site-gate";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("admin.dashboard"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

/** Each quick action opens its flow in one click (D-18 AC2); shown when the section is open. */
const QUICK_ACTIONS = [
  {
    section: "announcements",
    href: "/munkater/weboldal/hirdetesek/uj",
    label: "weeklyAnnouncement",
  },
  { section: "schedule", href: "/munkater/weboldal/rend/kivetel", label: "scheduleChange" },
  { section: "news", href: "/munkater/weboldal/hirek/uj", label: "newNews" },
  { section: "events", href: "/munkater/esemenyek/uj", label: "newEvent" },
] as const;

const WARNING_ACTION: Record<DashboardWarning["kind"], string> = {
  announcement: "/munkater/weboldal/hirdetesek/uj",
  holidays: "/munkater/weboldal/rend/kivetel",
  onboarding: "/munkater/weboldal/megjelenes",
  requests: "/munkater/weboldal/kerelmek",
};

/** *Vezérlőpult* — drafts, upcoming events, quick actions, warnings and new requests. */
export default async function AdminDashboardPage() {
  await requireWebsiteEditing();
  const [t, data, sections] = await Promise.all([
    getT("admin.dashboard"),
    loadDashboard(),
    getAdminSections(),
  ]);
  const quick = QUICK_ACTIONS.filter((a) => data.sectionIds.has(a.section));
  const showDrafts = ["news", "announcements", "events", "pages"].some((s) =>
    data.sectionIds.has(s),
  );

  return (
    <AdminPage
      title={t("title")}
      lead={t("lead")}
      testId="admin-dashboard"
      actions={
        quick.length > 0 ? (
          <nav
            aria-label={t("quick.heading")}
            data-testid="quick-actions"
            className="flex flex-wrap gap-2"
          >
            {quick.map((a, i) => (
              <ButtonLink
                key={a.section}
                href={a.href}
                variant={i === 0 ? "primary" : "outline"}
                size="sm"
              >
                {t(`quick.${a.label}`)}
              </ButtonLink>
            ))}
          </nav>
        ) : null
      }
    >
      <section aria-labelledby="dash-warnings" data-testid="dashboard-warnings">
        <h2 id="dash-warnings" className="text-fs-5 font-semibold">
          {t("warnings.heading")}
        </h2>
        {data.warnings.length === 0 ? (
          <p className="mt-3 text-muted">{t("warnings.none")}</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {data.warnings.map((w) => (
              <li
                key={w.kind}
                data-warning={w.kind}
                {...(w.kind === "requests" ? { "data-testid": "dashboard-requests" } : {})}
              >
                <Alert
                  tone="warning"
                  title={t(`warnings.${w.kind}.title`)}
                  action={
                    <ButtonLink href={WARNING_ACTION[w.kind]} variant="outline" size="sm">
                      {t(`warnings.${w.kind}.action`)}
                    </ButtonLink>
                  }
                >
                  <WarningBody warning={w} />
                </Alert>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.sectionIds.has("events") ? (
        <section aria-labelledby="dash-upcoming" data-testid="dashboard-upcoming">
          <h2 id="dash-upcoming" className="text-fs-5 font-semibold">
            {t("upcoming.heading")}
          </h2>
          <div className="mt-3">
            <DataTable<UpcomingEvent>
              caption={t("upcoming.caption")}
              captionHidden
              rows={data.upcoming}
              rowKey={(e) => e.id}
              empty={t("upcoming.empty")}
              columns={[
                {
                  key: "title",
                  header: t("drafts.title"),
                  rowHeader: true,
                  cell: (e) => (
                    <Link href="/munkater/esemenyek" className="font-semibold text-primary">
                      {e.title}
                    </Link>
                  ),
                },
                {
                  key: "when",
                  header: t("upcoming.when"),
                  cell: (e) => (
                    <>
                      <FormattedDate value={e.date} format="monthDay" />
                      {e.start !== null ? (
                        <>
                          {" "}
                          <FormattedTime value={e.start} />
                        </>
                      ) : null}
                    </>
                  ),
                },
              ]}
            />
          </div>
        </section>
      ) : null}

      {showDrafts ? (
        <section aria-labelledby="dash-drafts" data-testid="dashboard-drafts">
          <h2 id="dash-drafts" className="text-fs-5 font-semibold">
            {t("drafts.heading")}
          </h2>
          <div className="mt-3">
            <DataTable<DraftRow>
              caption={t("drafts.caption")}
              captionHidden
              rows={data.drafts}
              rowKey={(d) => `${d.type}-${d.id}`}
              empty={t("drafts.empty")}
              columns={[
                {
                  key: "title",
                  header: t("drafts.title"),
                  rowHeader: true,
                  cell: (d) => (
                    <Link
                      href={
                        d.type === "event"
                          ? `/munkater/esemenyek/${d.id}/szerkesztes`
                          : (sections.find((s) => s.id === d.section)?.href ?? "/munkater/weboldal")
                      }
                      className="inline-flex min-h-11 items-center font-semibold text-primary"
                    >
                      {d.title ?? (
                        <>
                          {t("drafts.announcementOf")}
                          {" "}
                          <FormattedDate value={d.date ?? data.today} format="monthDay" />
                        </>
                      )}
                    </Link>
                  ),
                },
                {
                  key: "type",
                  header: t("drafts.type"),
                  cell: (d) => <Badge>{t(`drafts.types.${d.type}`)}</Badge>,
                },
                {
                  key: "changed",
                  header: t("drafts.changed"),
                  cell: (d) => <FormattedDate value={d.updatedAt} format="short" />,
                },
              ]}
            />
          </div>
        </section>
      ) : null}
    </AdminPage>
  );
}

async function WarningBody({ warning }: { warning: DashboardWarning }) {
  const t = await getT("admin.dashboard");
  switch (warning.kind) {
    case "announcement":
      return <p>{t("warnings.announcement.body", { date: formatDateLong(warning.sunday) })}</p>;
    case "requests":
      return (
        <p data-count={warning.count}>{t("warnings.requests.body", { count: warning.count })}</p>
      );
    case "holidays":
      return (
        <>
          <p>{t("warnings.holidays.body")}</p>
          <ul className="mt-2 list-disc pl-6">
            {warning.days.map((d) => (
              <li key={d.date}>
                <FormattedDate value={d.date} format="monthDayLong" /> – {d.name}
              </li>
            ))}
          </ul>
        </>
      );
    case "onboarding":
      return (
        <>
          <p>{t("warnings.onboarding.body")}</p>
          <ul className="mt-2 list-disc pl-6">
            {ONBOARDING_STEPS.filter((s) => warning.missing.includes(s)).map((s) => (
              <li key={s}>{t(`warnings.onboarding.steps.${s}`)}</li>
            ))}
          </ul>
        </>
      );
  }
}
