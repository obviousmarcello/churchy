import Link from "next/link";
import { Badge, FormattedDate, StatusPill, type BadgeTone, type StatusTone } from "@churchy/ui";
import type { HrTicket } from "@churchy/contracts";
import type { SlaStatus, TicketStatus } from "@churchy/hr";
import { getT } from "@/i18n/server";

const STATUS_TONE: Record<TicketStatus, StatusTone> = {
  uj: "info",
  folyamatban: "pending",
  jovahagyasra_var: "warning",
  jovahagyva: "success",
  elutasitva: "danger",
  lezart: "neutral",
};

/** Ticket status as text + icon (StatusPill), never colour alone. */
export async function StatusBadge({ status }: { status: TicketStatus }) {
  const t = await getT("munkater.hr.status");
  return (
    <StatusPill status={STATUS_TONE[status]} data-testid="ticket-status" data-status={status}>
      {t(status)}
    </StatusPill>
  );
}

const SLA_TONE = {
  none: "neutral",
  ok: "success",
  reminder: "warning",
  overdue: "danger",
  metOnTime: "success",
  metLate: "danger",
} as const satisfies Record<SlaStatus["state"], BadgeTone>;

/** SLA badge (D-72): state in words, never colour alone. Nothing for tickets without an SLA. */
export async function SlaBadge({ sla }: { sla: SlaStatus }) {
  if (sla.state === "none") return null;
  const t = await getT("munkater.hr.sla");
  return (
    <Badge tone={SLA_TONE[sla.state]} data-testid="sla-badge" data-sla={sla.state}>
      {t(sla.state)}
    </Badge>
  );
}

/** SLA states worth a badge in a list row; on time is the default and stays quiet there. */
const SLA_IN_ROW: ReadonlySet<SlaStatus["state"]> = new Set(["reminder", "overdue", "metLate"]);

/** One row of a ticket list: reference and subject, then status and the quiet facts. */
export async function TicketRow({
  ticket,
  category,
  requester,
  sla,
  now,
  href,
  parish,
}: {
  ticket: HrTicket;
  category: string;
  requester: string;
  sla: SlaStatus;
  now: Date;
  /** Detail page; the workspace inbox by default. */
  href?: string;
  /** The parish of the ticket (diocesan inbox). */
  parish?: string;
}) {
  const t = await getT("munkater.hr.list");
  return (
    <li
      className="flex flex-col gap-1 border-t border-border py-3"
      data-testid="ticket-row"
      data-reference={ticket.reference}
    >
      <Link
        href={href ?? `/munkater/hr/${ticket.id}`}
        className="inline-flex min-h-11 flex-wrap items-baseline gap-x-2 py-1 text-fs-4 font-semibold text-text no-underline hover:underline hover:underline-offset-4"
      >
        <span className="text-fs-3 font-medium whitespace-nowrap text-muted tabular-nums">
          {ticket.reference}
        </span>
        {ticket.subject}
      </Link>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusBadge status={ticket.status} />
        {SLA_IN_ROW.has(sla.state) ? <SlaBadge sla={sla} /> : null}
        {/* Facts as one muted run; the separator sits after an item, so no wrapped line starts with it. */}
        <span className="flex flex-wrap gap-x-1.5 text-muted">
          {[
            parish !== undefined && parish !== "" ? (
              <span key="parish" data-testid="ticket-parish" className="font-medium text-text">
                {parish}
              </span>
            ) : null,
            <span key="category">{category}</span>,
            requester !== "" ? <span key="requester">{requester}</span> : null,
            ticket.anonymous ? <span key="anonymous">{t("anonymous")}</span> : null,
            <FormattedDate key="date" format="relative" value={ticket.createdAt} now={now} />,
          ]
            .filter(Boolean)
            .map((item, i, all) => (
              <span key={i}>
                {item}
                {i < all.length - 1 ? <span aria-hidden="true">{"\u00a0·"}</span> : null}
              </span>
            ))}
        </span>
      </div>
    </li>
  );
}
