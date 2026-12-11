import { notFound } from "next/navigation";
import { Alert, ButtonLink, EmptyState, FormattedDate } from "@churchy/ui";
import { getT } from "@/i18n/server";
import {
  aggregateUsages,
  detailUsages,
  filterUsages,
  totalUsages,
} from "@/lib/worship/usage-report";
import { getMemberEnv } from "@/server/workspace";
import { requireWorkspaceModule } from "@/server/workspace-nav";
import { canViewUsageReport, loadUsageData, usageRange } from "@/server/worship-usage";
import { getRightsLabel } from "@/server/worship-usage-labels";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.planReports.usage"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

const buttonClass =
  "inline-flex min-h-11 items-center justify-center rounded-control border border-border-strong bg-surface-raised px-3.5 font-medium text-text no-underline transition-colors duration-(--dur-2) hover:bg-hover";
const inputClass = "min-h-11 rounded-control border border-border-strong bg-surface-raised px-3";
const cell = "px-3 py-2 text-left align-top";

/**
 * *Énekhasználati kimutatás* (D-70 AC2): how often each song was sung in a period, from the
 * `song_usages` written when plans lock, with date range, song and location filters and the
 * Hungarian-Excel CSV. 404 for anyone without the song-library or rights permission.
 */
export default async function SongUsageReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireWorkspaceModule("ws.worship");
  const [env, t, query, rightsLabel] = await Promise.all([
    getMemberEnv(),
    getT("munkater.planReports.usage"),
    searchParams,
    getRightsLabel(),
  ]);
  if (!canViewUsageReport(env)) notFound();
  const one = (key: string) =>
    typeof query[key] === "string" && query[key] !== "" ? query[key] : undefined;
  const range = usageRange(one("tol"), one("ig"), env.today);
  const shown = range ?? usageRange(undefined, undefined, env.today)!;
  const songId = one("enek");
  const locationId = one("helyszin");

  const data = await loadUsageData(env, shown, rightsLabel);
  const facts = filterUsages(data.facts, {
    ...(songId ? { songId } : {}),
    ...(locationId ? { locationId } : {}),
  });
  const rows = aggregateUsages(facts);
  const detail = detailUsages(facts);
  const qs = new URLSearchParams({ tol: shown.from, ig: shown.to });
  if (songId) qs.set("enek", songId);
  if (locationId) qs.set("helyszin", locationId);
  const csv = `/munkater/liturgia/kimutatas/csv?${qs.toString()}`;

  return (
    <div className="flex max-w-5xl flex-col gap-5" data-testid="song-usage-report">
      <ButtonLink href="/munkater/liturgia" variant="outline" size="sm" className="self-start">
        {t("back")}
      </ButtonLink>
      <header>
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
          {t("heading")}
        </h1>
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
        <label className="flex flex-col gap-1">
          <span className="text-fs-2 text-muted">{t("song")}</span>
          <select name="enek" defaultValue={songId ?? ""} className={inputClass}>
            <option value="">{t("allSongs")}</option>
            {data.songs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {data.locations.length > 1 ? (
          <label className="flex flex-col gap-1">
            <span className="text-fs-2 text-muted">{t("location")}</span>
            <select name="helyszin" defaultValue={locationId ?? ""} className={inputClass}>
              <option value="">{t("allLocations")}</option>
              {data.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button type="submit" className={buttonClass}>
          {t("show")}
        </button>
        <a href={csv} className={`${buttonClass} ml-auto`} data-testid="song-usage-csv">
          {t("download")}
        </a>
        <a href={`${csv}&reszletes=1`} className={buttonClass}>
          {t("downloadDetail")}
        </a>
      </form>

      {range === null ? <Alert tone="danger" title={t("invalidRange")} /> : null}

      {rows.length === 0 ? (
        <EmptyState size="sm" title={t("empty")} />
      ) : (
        <>
          <section aria-labelledby="usage-sum-h" className="flex flex-col gap-2">
            <h2 id="usage-sum-h" className="font-heading text-fs-5 font-bold">
              {t("summaryHeading")}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-fs-3" aria-label={t("summaryLabel")}>
                <thead>
                  <tr className="border-b border-border-strong">
                    <th scope="col" className={cell}>
                      {t("title")}
                    </th>
                    <th scope="col" className={cell}>
                      {t("hymnalRefs")}
                    </th>
                    <th scope="col" className={cell}>
                      {t("authors")}
                    </th>
                    <th scope="col" className={cell}>
                      {t("rightsStatus")}
                    </th>
                    <th scope="col" className={cell}>
                      {t("count")}
                    </th>
                    <th scope="col" className={cell}>
                      {t("lastUsed")}
                    </th>
                  </tr>
                </thead>
                <tbody data-testid="song-usage-rows">
                  {rows.map((r) => (
                    <tr key={r.songId} className="border-b border-hairline">
                      <th scope="row" className={`${cell} font-semibold`}>
                        {r.title}
                      </th>
                      <td className={cell}>{r.hymnalRefs}</td>
                      <td className={cell}>{r.authors ?? ""}</td>
                      <td className={cell}>{r.rightsStatus}</td>
                      <td className={`${cell} tabular-nums`}>{r.count}</td>
                      <td className={cell}>
                        <FormattedDate value={r.lastDate} format="short" />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={4} className={cell}>
                      {t("total")}
                    </th>
                    <td
                      className={`${cell} font-semibold tabular-nums`}
                      data-testid="song-usage-total"
                    >
                      {totalUsages(rows)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section aria-labelledby="usage-detail-h" className="flex flex-col gap-2">
            <h2 id="usage-detail-h" className="font-heading text-fs-5 font-bold">
              {t("detailHeading")}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-fs-3" aria-label={t("detailLabel")}>
                <thead>
                  <tr className="border-b border-border-strong">
                    <th scope="col" className={cell}>
                      {t("date")}
                    </th>
                    <th scope="col" className={cell}>
                      {t("title")}
                    </th>
                    <th scope="col" className={cell}>
                      {t("plan")}
                    </th>
                    <th scope="col" className={cell}>
                      {t("location")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {detail.map((f) => (
                    <tr key={`${f.planId}-${f.songId}`} className="border-b border-hairline">
                      <td className={cell}>
                        <FormattedDate value={f.date} format="short" />
                      </td>
                      <td className={cell}>{f.title}</td>
                      <td className={cell}>{f.planTitle}</td>
                      <td className={cell}>{f.locationName ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
