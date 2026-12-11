import { getT } from "@/i18n/server";
import { toExcelCsv } from "@churchy/hu";
import {
  aggregateUsages,
  detailCsvRows,
  filterUsages,
  summaryCsvRows,
} from "@/lib/worship/usage-report";
import { getMemberEnv } from "@/server/workspace";
import { canViewUsageReport, loadUsageData, usageRange } from "@/server/worship-usage";
import { getRightsLabel } from "@/server/worship-usage-labels";

/**
 * CSV of the song usage report (D-70 AC2): UTF-8 with BOM and `;` separators, so it opens in
 * Hungarian Excel as is. Same gate and filters as the page (`tol`, `ig`, `enek`, `helyszin`);
 * `?reszletes=1` exports one line per usage instead of the per-song totals.
 */
export async function GET(request: Request) {
  const env = await getMemberEnv();
  if (!canViewUsageReport(env)) return new Response(null, { status: 404 });
  const params = new URL(request.url).searchParams;
  const range = usageRange(
    params.get("tol") ?? undefined,
    params.get("ig") ?? undefined,
    env.today,
  );
  if (range === null) return new Response(null, { status: 400 });

  const [t, rightsLabel] = await Promise.all([
    getT("munkater.planReports.usage"),
    getRightsLabel(),
  ]);
  const data = await loadUsageData(env, range, rightsLabel);
  const facts = filterUsages(data.facts, {
    ...(params.get("enek") ? { songId: params.get("enek")! } : {}),
    ...(params.get("helyszin") ? { locationId: params.get("helyszin")! } : {}),
  });
  const rows =
    params.get("reszletes") === "1"
      ? detailCsvRows(facts, {
          date: t("date"),
          title: t("title"),
          hymnalRefs: t("hymnalRefs"),
          authors: t("authors"),
          copyright: t("copyright"),
          rightsStatus: t("rightsStatus"),
          plan: t("plan"),
          location: t("location"),
        })
      : summaryCsvRows(aggregateUsages(facts), {
          title: t("title"),
          hymnalRefs: t("hymnalRefs"),
          authors: t("authors"),
          copyright: t("copyright"),
          rightsStatus: t("rightsStatus"),
          count: t("count"),
          firstUsed: t("firstUsed"),
          lastUsed: t("lastUsed"),
          total: t("total"),
        });
  const filename = `${t("filename", { from: range.from, to: range.to })}.csv`;
  return new Response(toExcelCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
