import {
  toExcelCsv,
  usageCsvRows,
  usageDetailRows,
} from "@churchy/booking";
import { getT } from "@/i18n/server";
import { loadRoomUsage, reportRange } from "@/server/room-usage";
import { getMemberEnv } from "@/server/workspace";

/**
 * CSV of the room usage report (D-62 AC2): UTF-8 with BOM and `;` separators, so it opens in
 * Hungarian Excel as is. Same gate as the page: only the rooms the actor may approve; 404 for
 * anyone who manages none. `?reszletes=1` exports one line per booking instead of the monthly
 * totals.
 */
export async function GET(request: Request) {
  const env = await getMemberEnv();
  const params = new URL(request.url).searchParams;
  const range = reportRange(
    params.get("tol") ?? undefined,
    params.get("ig") ?? undefined,
    env.today,
  );
  if (range === null) return new Response(null, { status: 400 });
  const usage = await loadRoomUsage(env, range);
  if (usage === null) return new Response(null, { status: 404 });

  const t = await getT("munkater.roomJobs.report");
  const names = { room: usage.roomName, team: usage.teamName };
  const rows =
    params.get("reszletes") === "1"
      ? usageDetailRows(usage.bookings, usage.query, names, {
          date: t("date"),
          from: t("fromTime"),
          to: t("toTime"),
          room: t("room"),
          team: t("team"),
          title: t("titleColumn"),
          attendees: t("attendees"),
          noTeam: t("noTeam"),
        })
      : usageCsvRows(usage.rows, names, {
          month: t("month"),
          room: t("room"),
          team: t("team"),
          bookings: t("bookings"),
          hours: t("hours"),
          total: t("total"),
          noTeam: t("noTeam"),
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
