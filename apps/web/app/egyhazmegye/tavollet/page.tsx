import { notFound } from "next/navigation";
import { FormattedDate } from "@churchy/ui";
import { addDays } from "@churchy/hu";
import { can } from "@churchy/policy";
import { DataTable } from "@/components/admin";
import { getT } from "@/i18n/server";
import { getOrgHrEnv, profileKey } from "@/server/org-hr";

export async function generateMetadata() {
  const [nav, common] = await Promise.all([getT("common.nav"), getT("common")]);
  return {
    title: `${nav("sections.orgAbsences")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

const DAYS_AHEAD = 90;

/**
 * *Távollétek* (D-85): approved absences across the linked parishes for the next 90 days. The
 * portal never reads people records, so a row names the staff member's position, not the person;
 * the reason (category) only shows where the policy allows it for that delegated category.
 */
export default async function PortalAbsencesPage() {
  const env = await getOrgHrEnv();
  if (env === null) notFound();
  const t = await getT("portal.absences");
  const parishName = new Map(env.parishes.map((p) => [p.tenantId, p.name]));
  const absences = (
    await env.repos.absences.list(env.ctx, {
      from: env.today,
      to: addDays(env.today, DAYS_AHEAD),
      statuses: ["approved"],
    })
  ).filter((a) => can(env.actor, "hr.absence.viewCalendar", { tenantId: a.tenantId }));
  const tickets = new Map(env.rows.map((r) => [r.ticket.id, r]));

  return (
    <div className="flex flex-col gap-6" data-testid="portal-absences">
      <header>
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">{t("title")}</h1>
        <p className="mt-1 max-w-prose text-fs-4 text-muted">{t("lead", { days: DAYS_AHEAD })}</p>
      </header>
      {absences.length === 0 ? (
        <p data-testid="portal-absences-empty">{t("empty")}</p>
      ) : (
        <DataTable
          caption={t("title")}
          captionHidden
          testId="portal-absences-table"
          rows={absences}
          rowKey={(a) => a.id}
          empty={t("empty")}
          columns={[
            {
              key: "parish",
              header: t("colParish"),
              rowHeader: true,
              cell: (a) => parishName.get(a.tenantId),
            },
            {
              key: "position",
              header: t("colPosition"),
              cell: (a) => env.profiles.get(profileKey(a.tenantId, a.personId))?.position ?? "–",
            },
            {
              key: "period",
              header: t("colPeriod"),
              cell: (a) => (
                <span className="whitespace-nowrap">
                  <FormattedDate format="monthDay" value={a.startDate} /> –{" "}
                  <FormattedDate format="monthDay" value={a.endDate} />
                </span>
              ),
            },
            {
              key: "reason",
              header: t("colReason"),
              // The reason only where the policy shows it; otherwise a quiet "away".
              cell: (a) => {
                const row = a.ticketId === null ? undefined : tickets.get(a.ticketId);
                return row !== undefined &&
                  can(env.actor, "hr.absence.viewDetails", {
                    tenantId: a.tenantId,
                    category: {
                      id: row.category.id,
                      key: row.category.key,
                      confidential: row.category.confidential,
                    },
                  }) ? (
                  row.category.name
                ) : (
                  <span className="text-muted">{t("away")}</span>
                );
              },
            },
          ]}
        />
      )}
    </div>
  );
}
