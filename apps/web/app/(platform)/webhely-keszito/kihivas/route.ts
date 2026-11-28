import { publicBuilderRuntime } from "@/server/site-builder-public";

export const dynamic = "force-dynamic";

/** A fresh, signed proof-of-work challenge for the landing page's bot check (no cookie, never cached). */
export async function GET(): Promise<Response> {
  const runtime = publicBuilderRuntime();
  if (!runtime)
    return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  return Response.json(runtime.botCheck.issue(), { headers: { "cache-control": "no-store" } });
}
