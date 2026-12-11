import { notFound } from "next/navigation";
import { Alert, EmptyState } from "@churchy/ui";
import { formatDecimal } from "@churchy/hu";
import { formatUsageMonth } from "@churchy/booking";
import { getT } from "@/i18n/server";
import { loadRoomUsage, reportRange } from "@/server/room-usage";
import { getMemberEnv } from "@/server/workspace";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.roomJobs.report"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

const buttonClass =
  "inline-flex min-h-11 items-center justify-center rounded-control border border-border-strong bg-surface-raised px-3.5 font-medium text-text no-underline transition-colors duration-(--dur-2) hover:bg-hover";
const inputClass = "min-h-11 rounded-control border border-border-strong bg-surface-raised px-3";
const cell = "px-3 py-2 text-left";

/**
 * *Kimutatás* (D-62): room usage per month, room and team over a date range, for the rooms the
 * actor may approve, with the Hungarian-Excel CSV download. 404 for anyone who manages no room.
 */
export default async function RoomUsageReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [env, t, query] = await Promise.all([
    getMemberEnv(),
    getT("munkater.roomJobs.report"),
    searchParams,
  ]);
  const one = (key: string) => (typeof query[key] === "string" ? query[key] : undefined);
  const range = reportRange(one("tol"), one("ig"), env.today);
  const shown = range ?? reportRange(undefined, undefined, env.today)!;
  const usage = await loadRoomUsage(env, shown);
  if (usage === null) notFound();
  const csv = `/munkater/foglalas/kimutatas/csv?tol=${shown.from}&ig=${shown.to}`;

  return (
    <div className="flex flex-col gap-4" data-testid="room-usage-report">
      <header>
        <h2 className="m-0 text-fs-5 font-semibold">{t("title")}</h2>
        <p className="mt-1 text-fs-4 text-muted">{t("lead")}</p>
      </header>

      <form method="get" className="flex flex-wrap items-end gap-3 print:hidden">
        <label className="flex flex-col gap-1">
          <span className="text-fs-2 text-muted">{t("from")}</span>
          <input type="date" name="tol" defaultValue={shown.from} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-fs-2 text-muted">{t("to")}</span>
          <input type="date" name="ig" defaultValue={shown.to} className={inputClass} />
        </label>
        <button type="submit" className={buttonClass}>
          {t("show")}
        </button>
        <a href={csv} className={`${buttonClass} ml-auto`} data-testid="usage-csv">
          {t("download")}
        </a>
        <a href={`${csv}&reszletes=1`} className={buttonClass}>
          {t("downloadDetail")}
        </a>
      </form>

      {range === null ? <Alert tone="danger" title={t("invalidRange")} /> : null}

      {usage.rows.length === 0 ? (
        <EmptyState size="sm" title={t("empty")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-fs-3" aria-label={t("tableLabel")}>
            <thead>
              <tr className="border-b border-border-strong">
                <th scope="col" className={cell}>
                  {t("month")}
                </th>
                <th scope="col" className={cell}>
                  {t("room")}
                </th>
                <th scope="col" className={cell}>
                  {t("team")}
                </th>
                <th scope="col" className={`${cell} text-right`}>
                  {t("bookings")}
                </th>
                <th scope="col" className={`${cell} text-right`}>
                  {t("hours")}
                </th>
              </tr>
            </thead>
            <tbody>
              {usage.rows.map((r) => (
                <tr
                  key={`${r.month}|${r.roomId}|${r.teamId ?? ""}`}
                  className="border-b border-border"
                  data-testid="usage-row"
                >
                  <td className={cell}>{formatUsageMonth(r.month)}</td>
                  <td className={cell}>{usage.roomName(r.roomId)}</td>
                  <td className={cell}>
                    {r.teamId === null ? t("noTeam") : usage.teamName(r.teamId)}
                  </td>
                  <td className={`${cell} text-right`}>{r.bookings}</td>
                  <td className={`${cell} text-right`}>
                    {formatDecimal(r.hours, { fractionDigits: 2 })}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold" data-testid="usage-total">
                <th scope="row" colSpan={3} className={cell}>
                  {t("total")}
                </th>
                <td className={`${cell} text-right`}>{usage.totals.bookings}</td>
                <td className={`${cell} text-right`}>
                  {formatDecimal(usage.totals.hours, { fractionDigits: 2 })}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
