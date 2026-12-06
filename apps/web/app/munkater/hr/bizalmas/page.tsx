import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Badge, EmptyState, FormattedDate, FormattedDateTime } from "@churchy/ui";
import { can } from "@churchy/policy";
import { StatusBadge } from "@/components/hr/badges";
import { getT } from "@/i18n/server";
import { categoryOf, getHrEnv, ticketResource } from "@/server/hr";
import { accessesOfTenant } from "@/server/hr-audit";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.hr.inbox"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

/**
 * *Bizalmas ügyek* (D-74): the inbox of the scoped confidential handler. It lists only what the
 * handler may open (`hr.ticket.read`), by reference and category: the subject and the content stay
 * behind the *Betekintés oka* step, which logs every opening.
 */
export default async function ConfidentialInboxPage() {
  const [env, t] = await Promise.all([getHrEnv(), getT("munkater.hr.inbox")]);
  if (!env.confidentialOn || !can(env.actor, "hr.confidential.inbox", { tenantId: env.tenantId })) {
    notFound();
  }
  const [tickets, accesses] = await Promise.all([
    env.repos.hr.listTickets(env.ctx),
    accessesOfTenant(env.tenantId),
  ]);
  const rows = tickets.flatMap((ticket) => {
    const category = categoryOf(env, ticket);
    if (category === undefined || !ticket.confidential) return [];
    if (!can(env.actor, "hr.ticket.read", ticketResource(env.tenantId, ticket, category))) {
      return [];
    }
    const mine = accesses.filter(
      (a) => a.ticketId === ticket.id && a.kind !== "requester" && a.personId === env.me?.personId,
    );
    return [{ ticket, category, last: mine[0]?.at ?? null, reads: mine.length }];
  });
  return (
    <div className="flex flex-col gap-6" data-testid="hr-confidential-inbox">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
            {t("title")}
          </h1>
          <p className="mt-1 max-w-[62ch] text-fs-4 text-muted">{t("lead")}</p>
        </div>
      </header>
      <Alert tone="info" title={t("noticeTitle")}>
        <p>{t("noticeBody")}</p>
      </Alert>
      {rows.length === 0 ? (
        <EmptyState size="sm" title={t("empty")} />
      ) : (
        <ul className="m-0 flex list-none flex-col border-b border-border p-0">
          {rows.map(({ ticket, category, last, reads }) => (
            <li
              key={ticket.id}
              className="flex flex-col gap-1 border-t border-border py-3"
              data-testid="confidential-row"
              data-reference={ticket.reference}
            >
              <Link
                href={`/munkater/hr/${ticket.id}`}
                className="inline-flex min-h-11 flex-wrap items-baseline gap-x-2 py-1 text-fs-4 font-semibold text-text no-underline hover:underline hover:underline-offset-4"
              >
                <span className="text-fs-3 font-medium whitespace-nowrap text-muted tabular-nums">
                  {ticket.reference}
                </span>
                <span>{category.name}</span>
              </Link>
              <div className="flex flex-wrap items-center gap-2 text-muted">
                <StatusBadge status={ticket.status} />
                {ticket.anonymous ? <Badge tone="neutral">{t("anonymous")}</Badge> : null}
                {ticket.handover !== null ? <Badge tone="info">{t("handedOver")}</Badge> : null}
                <span>
                  {t("received")} <FormattedDate format="long" value={ticket.createdAt} />
                </span>
                <span>
                  {last === null ? (
                    t("neverOpened")
                  ) : (
                    <>
                      {t("lastOpened")} <FormattedDateTime value={last} />
                      {" · "}
                      {t("reads", { count: reads })}
                    </>
                  )}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
