import { publicRoute } from "@/server/policy";
import { clientAddress } from "@/server/request-limiter";
import { publicBuilderRuntime } from "@/server/site-builder-public";
import { runPublicBuild, type PublicEvent } from "@/server/site-builder/public/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Starts the real crawl/collect/draft process for an anonymous visitor (the landing page's
 * paste-URL box) and streams its progress as NDJSON, one event per line: `{type:"stage"…}` while
 * it runs, then exactly one of `{type:"draft", token, expiresAt}` or `{type:"failed", code}`.
 *
 * Why a stream and not a polled status endpoint: a run is short (<= 120 s, one model call), the
 * visitor watches it, a poll needs a status table and a second public endpoint, and the stream is
 * what the operator console already does. The draft token is only in the final event and then in
 * the preview URL; no cookie is set anywhere. Errors are generic codes. Nothing is logged here
 * (no URL, text or address). docs/runbooks/site-builder.md.
 */

/** At most this many public builds at once on one server. */
const MAX_CONCURRENT = 4;
let running = 0;

const HEADERS = {
  "content-type": "application/x-ndjson; charset=utf-8",
  "cache-control": "no-store",
} as const;
const line = (event: PublicEvent) => new TextEncoder().encode(`${JSON.stringify(event)}\n`);
const failed = (code: Extract<PublicEvent, { type: "failed" }>["code"], status = 400) =>
  new Response(line({ type: "failed", code }), { status, headers: HEADERS });

export const POST = publicRoute(async (request: Request) => {
  const runtime = publicBuilderRuntime();
  if (!runtime) return failed("unavailable", 503);
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 8000) return failed("invalid_request");
    body = JSON.parse(text);
  } catch {
    return failed("invalid_request");
  }
  if (running >= MAX_CONCURRENT) return failed("busy", 429);

  running++;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        await runPublicBuild(
          { body, ip: clientAddress(request.headers) },
          { ...runtime.runDeps, signal: request.signal },
          (e) => controller.enqueue(line(e)),
        );
      } catch (error) {
        // Diagnostics only: the error class and a short error code (e.g. a Postgres SQLSTATE or a
        // network error code), never the message, which could carry hosts or connection details.
        const code = (error as { code?: unknown } | null)?.code;
        console.error("site_builder.public_route_exception", {
          name: error instanceof Error ? error.name : typeof error,
          code: typeof code === "string" && code.length <= 24 ? code : undefined,
        });
        controller.enqueue(line({ type: "failed", code: "error" }));
      } finally {
        running--;
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: HEADERS });
});
