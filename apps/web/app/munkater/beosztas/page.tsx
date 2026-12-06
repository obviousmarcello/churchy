import { notFound } from "next/navigation";
import {
  Badge,
  ButtonLink,
  EmptyState,
  FormattedDate,
  FormattedTime,
  SegmentedNav,
} from "@churchy/ui";
import { can } from "@churchy/policy";
import { AssignmentButtons } from "@/components/workspace/assignment-buttons";
import { AssignPicker, SwapButton } from "@/components/worship/assignment-tools";
import { FillMonthButton } from "@/components/rota/fill-month-button";
import { getEntryLabels } from "@/components/workspace/entry-labels";
import { getT } from "@/i18n/server";
import { MONTH_PARAM, parseMonth, shiftMonth } from "@/lib/rota/month";
import type { RankReason } from "@/lib/worship/ranking";
import { loadRotaMonth, rotaCandidates } from "@/server/rota";
import {
  assignToRota,
  fillRotaMonth,
  requestRotaSwap,
  respondToRotaDuty,
  takeOverRotaDuty,
} from "@/server/rota-actions";
import { getMemberEnv } from "@/server/workspace";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.rota"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

const TONE = {
  requested: "warning",
  accepted: "success",
  declined: "danger",
  swap_requested: "warning",
  cancelled: "neutral",
} as const;

const monthName = new Intl.DateTimeFormat("hu-HU", {
  timeZone: "Europe/Budapest",
  year: "numeric",
  month: "long",
});

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * *Szolgálati beosztás* (FR-812, D-67 generic part): the services of a month, the positions of one
 * team and who serves. Leaders of the team assign people through the ranking or fill the month at
 * once; members answer requests and swap. Music teams are planned with the service plan.
 */
export default async function RotaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [env, query, t, labels, assignmentsT] = await Promise.all([
    getMemberEnv(),
    searchParams,
    getT("munkater.rota"),
    getEntryLabels(),
    getT("munkater.worship.assignments"),
  ]);
  if (!can(env.actor, "rota.view", { tenantId: env.tenantId })) notFound();
  const month = parseMonth(query[MONTH_PARAM], env.today);
  const data = await loadRotaMonth(env, first(query["csapat"]), month);
  const { team, grid, manage, isMember, personName } = data;
  const me = env.me?.personId ?? null;
  const positions = new Map(data.positions.map((p) => [p.id, p]));

  const href = (patch: { month?: string; team?: string }) => {
    const params = new URLSearchParams();
    if (team !== null || patch.team) params.set("csapat", patch.team ?? team?.id ?? "");
    params.set(MONTH_PARAM, patch.month ?? month);
    return `/munkater/beosztas?${params.toString()}`;
  };
  const monthLabel = monthName.format(new Date(`${month}-15T12:00:00Z`));
  const reasonText = (r: RankReason) =>
    r.kind === "notServed"
      ? assignmentsT("reasons.notServed", { weeks: r.weeks })
      : r.kind === "servedRecently"
        ? assignmentsT("reasons.servedRecently", { count: r.count })
        : assignmentsT("reasons.overMonthlyMax");

  return (
    <div className="flex flex-col gap-6" data-testid="rota-page">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
            {t("title")}
          </h1>
          <p className="mt-1 text-fs-4 text-muted">{t("lead")}</p>
        </div>
        {manage && team !== null ? (
          <FillMonthButton
            fill={fillRotaMonth.bind(null, team.id, month)}
            disabled={grid.missingTotal === 0}
          />
        ) : null}
      </header>

      {team === null ? (
        <EmptyState title={t("noTeams")} description={t("noTeamsBody")} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedNav
              label={t("teams")}
              data-testid="rota-teams"
              items={data.teams.map((x) => ({
                label: x.name,
                href: href({ team: x.id }),
                current: x.id === team.id,
              }))}
            />
            <nav aria-label={t("months")} className="flex items-center gap-2">
              <ButtonLink
                href={href({ month: shiftMonth(month, -1) })}
                variant="outline"
                size="sm"
                data-testid="rota-prev"
              >
                {t("prev")}
              </ButtonLink>
              <h2
                className="m-0 min-w-36 text-center text-fs-4 font-semibold"
                data-testid="rota-month"
              >
                {monthLabel}
              </h2>
              <ButtonLink
                href={href({ month: shiftMonth(month, 1) })}
                variant="outline"
                size="sm"
                data-testid="rota-next"
              >
                {t("next")}
              </ButtonLink>
            </nav>
          </div>

          <p className="m-0 text-muted" data-testid="rota-summary" role="status">
            {grid.rows.length === 0
              ? t("summary.none")
              : grid.missingTotal === 0
                ? t("summary.complete", { count: grid.rows.length })
                : t("summary.missing", { rows: grid.rowsMissing, count: grid.missingTotal })}
          </p>

          {grid.rows.length === 0 ? (
            <EmptyState size="sm" title={t("noServices")} />
          ) : (
            <ol className="m-0 flex list-none flex-col p-0" data-testid="rota-services">
              {grid.rows.map((row) => {
                const service = data.services.find((s) => s.key === row.service.key);
                const open = row.cells.filter((c) => c.open);
                return (
                  <li
                    key={row.service.key}
                    className="grid gap-3 border-t border-border py-4 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-6"
                    data-testid="rota-service"
                  >
                    <div className="flex flex-col gap-1">
                      <p className="m-0 font-semibold">
                        <FormattedDate
                          value={row.service.startsAt}
                          format="relative"
                          now={env.now}
                        />{" "}
                        <FormattedTime value={row.service.startsAt} />
                      </p>
                      <p className="m-0 text-muted first-letter:uppercase">
                        {service?.title}
                        {service?.locationName ? ` · ${service.locationName}` : ""}
                      </p>
                      {row.missing > 0 ? (
                        <Badge tone="warning" className="w-fit" data-testid="rota-missing">
                          {t("missing", { count: row.missing })}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex min-w-0 flex-col gap-3">
                      <dl className="m-0 grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
                        {row.cells.map((cell) => {
                          const position = positions.get(cell.positionId);
                          return (
                            <div key={cell.positionId} data-testid="rota-position">
                              <dt className="text-fs-2 font-semibold text-muted">
                                {position?.name}
                              </dt>
                              <dd className="m-0 mt-1 flex flex-col gap-1.5">
                                {cell.entries.length === 0 ? (
                                  <span
                                    className={cell.missing > 0 ? "text-warning" : "text-muted"}
                                  >
                                    {cell.missing > 0 ? t("nobody") : t("notNeeded")}
                                  </span>
                                ) : null}
                                {cell.entries.map((entry) => {
                                  const mine = me !== null && entry.personId === me;
                                  return (
                                    <div
                                      key={entry.assignmentId}
                                      className="flex flex-wrap items-center gap-x-2 gap-y-1"
                                      data-testid="rota-entry"
                                    >
                                      <span className={mine ? "font-bold" : undefined}>
                                        {personName(entry.personId)}
                                      </span>
                                      {mine ? <Badge tone="info">{t("you")}</Badge> : null}
                                      {entry.status !== "accepted" ? (
                                        <Badge tone={TONE[entry.status]}>
                                          {labels.assignmentStatus[entry.status]}
                                        </Badge>
                                      ) : null}
                                      {mine && entry.status === "requested" ? (
                                        <AssignmentButtons
                                          id={entry.assignmentId}
                                          respond={respondToRotaDuty}
                                        />
                                      ) : null}
                                      {mine && entry.status === "accepted" ? (
                                        <SwapButton
                                          mode="request"
                                          action={requestRotaSwap.bind(null, entry.assignmentId)}
                                        />
                                      ) : null}
                                      {!mine && entry.status === "swap_requested" && isMember ? (
                                        <SwapButton
                                          mode="takeOver"
                                          action={takeOverRotaDuty.bind(null, entry.assignmentId)}
                                        />
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </dd>
                            </div>
                          );
                        })}
                      </dl>
                      {manage && open.length > 0 ? (
                        <details className="rounded-control border border-border px-3 py-2">
                          <summary
                            className="min-h-11 cursor-pointer py-2 font-semibold text-primary"
                            data-testid="rota-assign-toggle"
                          >
                            {t("assign")}
                          </summary>
                          <div className="flex flex-col gap-4 pb-2">
                            {open.map((cell) => {
                              const position = positions.get(cell.positionId);
                              if (position === undefined) return null;
                              const candidates = rotaCandidates(data, {
                                positionId: cell.positionId,
                                startsAt: row.service.startsAt,
                                endsAt: row.service.endsAt,
                                takenPersonIds: cell.entries.map((e) => e.personId),
                              }).slice(0, 6);
                              return (
                                <div key={cell.positionId} className="flex flex-col gap-1">
                                  <span className="font-semibold">{position.name}</span>
                                  <AssignPicker
                                    positionName={position.name}
                                    candidates={candidates.map((c) => ({
                                      personId: c.personId,
                                      label: `${personName(c.personId)} – ${c.reasons.map(reasonText).join(", ")}`,
                                    }))}
                                    assign={assignToRota.bind(
                                      null,
                                      team.id,
                                      row.service.key,
                                      row.service.startsAt,
                                      cell.positionId,
                                    )}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </details>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {grid.perPerson.size > 0 ? (
            <section
              aria-labelledby="rota-load"
              className="flex flex-col gap-2 border-t border-border pt-5"
              data-testid="rota-load"
            >
              <h2 id="rota-load" className="text-fs-5 font-semibold">
                {t("load.title")}
              </h2>
              <p className="m-0 text-muted">{t("load.lead")}</p>
              <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-1 p-0">
                {[...grid.perPerson.entries()]
                  .map(([personId, count]) => ({ name: personName(personId), count }))
                  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "hu"))
                  .map((p) => (
                    <li key={p.name}>
                      {p.name} <span className="font-semibold tabular-nums">{p.count}×</span>
                    </li>
                  ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
