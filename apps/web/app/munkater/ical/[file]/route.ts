import { systemCtx, EVENT_FEED_TOKEN_PATTERN } from "@churchy/contracts";
import { getTranslations } from "next-intl/server";
import { LOCALE } from "@/i18n/request";
import { buildEventFeed } from "@/server/event-feed";
import { getRequestNow } from "@/server/clock";
import { getRequestRepositories } from "@/server/repositories";
import { getRequestContext } from "@/server/session";

export const dynamic = "force-dynamic";

// The personal calendar feed: `/munkater/ical/<token>.ics` (D-59, SDD §22.2). Calendar apps fetch it
// without a session or cookies (the proxy skips `.ics`), so the secret token in the path is the only
// credential; it is looked up (as a SHA-256 hash) in the church of the request. Anything that is not a
// live token answers the same 404, whether the file name is malformed, the token unknown, replaced
// by a newer one, or the person is gone. Like the music feed, the church comes from the request
// (host-based resolution, D-03).
export async function GET(request: Request, ctx: { params: Promise<{ file: string }> }) {
  const notFound = () =>
    new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  const { file } = await ctx.params;
  if (!file.endsWith(".ics")) return notFound();
  const token = file.slice(0, -".ics".length);
  if (!EVENT_FEED_TOKEN_PATTERN.test(token)) return notFound();

  let calendar: string | null;
  try {
    const { tenantId } = await getRequestContext();
    if (tenantId === undefined) return notFound();
    const repos = await getRequestRepositories();
    const feed = await repos.events.findFeedByToken(systemCtx(tenantId), token);
    if (feed === null) return notFound();
    const [t, tenant] = await Promise.all([
      getTranslations({ locale: LOCALE, namespace: "munkater.eventInvites.feed" }),
      repos.tenants.current(systemCtx(tenantId)),
    ]);
    calendar = await buildEventFeed({
      repos,
      tenantId,
      feed,
      origin: new URL(request.url).origin,
      now: await getRequestNow(),
      labels: { calendarName: t("calendarName", { church: tenant?.name ?? "" }), busy: t("busy") },
    });
  } catch (error) {
    console.error(
      "[ical] Failed to build a calendar feed:",
      error instanceof Error ? error.name : "error",
    );
    // The calendar app tries again later and keeps the events it has.
    return new Response(null, { status: 503 });
  }
  if (calendar === null) return notFound();
  return new Response(calendar, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="naptar.ics"',
      // The file holds the events of one person: no shared cache keeps it.
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
