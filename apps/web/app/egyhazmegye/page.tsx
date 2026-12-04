import { notFound } from "next/navigation";
import { Alert, ButtonLink } from "@churchy/ui";
import { isOpen, ticketStats } from "@churchy/hr";
import { DataTable } from "@/components/admin";
import { TicketRow } from "@/components/hr/badges";
import { ScopePanel } from "@/components/portal/scope-panel";
import { getT } from "@/i18n/server";
import { getOrgHrEnv, reachableParishes, type OrgTicketRow } from "@/server/org-hr";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("portal.home"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

const H2 = "text-fs-5 font-semibold";

const statOf = (
  rows: readonly OrgTicketRow[],
  env: NonNullable<Awaited<ReturnType<typeof getOrgHrEnv>>>,
) =>
  ticketStats(
    rows.map(({ ticket, category }) => ({
      id: ticket.id,
      categoryId: ticket.categoryId,
      status: ticket.status,
      createdAt: ticket.createdAt,
      closedAt: ticket.closedAt,
      slaHours: category.slaHours,
    })),
    env.now,
    env.calendar,
  );

/**
 * *Áttekintés* (D-85): a compact status line, the worklist (overdue, then awaiting approval, then
 * new tickets across the linked parishes) and the counts per parish. Only delegated, non-confidential tickets the actor may read
 * are counted — the figures never reveal what is out of scope.
 */
export default async function PortalDashboardPage() {
  const env = await getOrgHrEnv();
  if (env === null) notFound();
  const t = await getT("portal.overview");
  const stats = statOf(env.rows, env);
  const parishes = reachableParishes(env);
  const overdue = env.rows.filter((r) => stats.overdueIds.includes(r.ticket.id));
  overdue.sort(
    (a, b) => stats.overdueIds.indexOf(a.ticket.id) - stats.overdueIds.indexOf(b.ticket.id),
  );
  const median =
    stats.medianResolutionMinutes === null
      ? "–"
      : String(Math.round(stats.medianResolutionMinutes / 60));
  // One compact status line instead of metric tiles (spec §6); the counts lead to the worklist.
  const figures: { id: string; label: string; value: string }[] = [
    { id: "open", label: t("open"), value: String(stats.open) },
    { id: "overdue", label: t("overdue"), value: String(stats.overdueIds.length) },
    { id: "waiting", label: t("waiting"), value: String(stats.byStatus.jovahagyasra_var) },
    { id: "new", label: t("new"), value: String(stats.byStatus.uj) },
    {
      id: "median",
      label: t("median"),
      value: median === "–" ? median : t("hours", { count: median }),
    },
  ];
  // Worklist: overdue first, then awaiting approval, then new; each ticket once.
  const open = env.rows.filter((r) => isOpen(r.ticket.status));
  const rank = (r: OrgTicketRow) =>
    stats.overdueIds.includes(r.ticket.id)
      ? 0
      : r.ticket.status === "jovahagyasra_var"
        ? 1
        : r.ticket.status === "uj"
          ? 2
          : 3;
  const worklist = open
    .filter((r) => rank(r) < 3)
    .sort((a, b) => rank(a) - rank(b) || overdue.indexOf(a) - overdue.indexOf(b));
  const byParish = parishes.map((p) => {
    const own = env.rows.filter((r) => r.ticket.tenantId === p.tenantId);
    const s = statOf(own, env);
    return { ...p, open: s.open, overdue: s.overdueIds.length, total: own.length };
  });

  return (
    <div className="flex flex-col gap-8" data-testid="portal-dashboard">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
            {t("title")}
          </h1>
          <p className="mt-1 max-w-prose text-fs-4 text-muted">{t("lead")}</p>
        </div>
        <ButtonLink href="/egyhazmegye/kerelmek" data-testid="portal-to-requests">
          {t("toRequests")}
        </ButtonLink>
      </header>

      <dl
        aria-label={t("figures")}
        className="m-0 flex flex-wrap gap-x-6 gap-y-2 border-y border-border py-3"
        data-testid="portal-figures"
      >
        {figures.map((f) => (
          <div key={f.id} className="flex items-baseline gap-1.5" data-figure={f.id}>
            <dt className="text-muted">{f.label}</dt>
            <dd className="m-0 font-semibold tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>

      <section
        aria-labelledby="portal-worklist"
        className="flex flex-col gap-3"
        data-testid="portal-overdue"
      >
        <h2 id="portal-worklist" className={H2}>
          {t("worklist")}
        </h2>
        {worklist.length === 0 ? (
          <p className="text-muted">{t("worklistEmpty")}</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {worklist.map((r) => (
              <TicketRow
                key={r.ticket.id}
                ticket={r.ticket}
                category={r.category.name}
                requester={r.requester}
                parish={r.parish}
                sla={r.sla}
                now={env.now}
                href={`/egyhazmegye/kerelmek/${r.ticket.id}`}
              />
            ))}
          </ul>
        )}
      </section>

      {parishes.length === 0 ? (
        <Alert tone="info" title={t("emptyTitle")}>
          <p>{t("emptyBody")}</p>
        </Alert>
      ) : (
        <section aria-labelledby="portal-by-parish" className="flex flex-col gap-3">
          <h2 id="portal-by-parish" className={H2}>
            {t("byParish")}
          </h2>
          <DataTable
            caption={t("byParish")}
            captionHidden
            testId="portal-by-parish"
            rows={byParish}
            rowKey={(p) => p.tenantId}
            empty={t("emptyBody")}
            columns={[
              {
                key: "parish",
                header: t("colParish"),
                rowHeader: true,
                cell: (p) => (
                  <a
                    href={`/egyhazmegye/kerelmek?plebania=${p.tenantId}`}
                    data-parish={p.tenantId}
                    className="inline-flex min-h-11 items-center font-semibold text-primary"
                  >
                    {p.name}
                  </a>
                ),
              },
              {
                key: "open",
                header: t("colOpen"),
                align: "end",
                cell: (p) => <span className="tabular-nums">{p.open}</span>,
              },
              {
                key: "overdue",
                header: t("colOverdue"),
                align: "end",
                cell: (p) => <span className="tabular-nums">{p.overdue}</span>,
              },
              {
                key: "total",
                header: t("colTotal"),
                align: "end",
                cell: (p) => <span className="tabular-nums">{p.total}</span>,
              },
            ]}
          />
        </section>
      )}

      <ScopePanel env={env} />
    </div>
  );
}
