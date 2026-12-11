import { toExcelCsv } from "@churchy/booking";
import { getT } from "@/i18n/server";
import {
  SONG_COLUMNS,
  TEMPLATE_EXAMPLE,
  TEMPLATE_HEADERS,
} from "@/lib/worship/song-import/columns";
import { canServer } from "@/lib/permissions/server";
import { getRequestContext } from "@/server/session";
import { isWorkspaceModuleOn } from "@/server/workspace-nav";

/**
 * The song CSV template (D-64 AC4): Hungarian headers, one fictitious example row, UTF-8 with BOM
 * and `;` separators so it opens in Hungarian Excel as is. Same gate as the import page
 * (`music.song.manage`); 404 for anyone else.
 */
export async function GET() {
  const { tenantId } = await getRequestContext();
  if (
    tenantId === undefined ||
    !(await isWorkspaceModuleOn("ws.music.songs")) ||
    !(await canServer("music.song.manage", { tenantId }))
  ) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const t = await getT("munkater.songImport");
  const body = toExcelCsv([TEMPLATE_HEADERS, SONG_COLUMNS.map((c) => TEMPLATE_EXAMPLE[c])]);
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${t("templateFilename")}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
