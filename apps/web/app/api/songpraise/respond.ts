import { ForbiddenError, UnauthorizedError } from "@/server/music/errors";

/**
 * The JSON response of a SongPraise route (`songpraise-dialog.tsx` reads them). The lists of
 * SongPraise are public, but the answers are per user (song admins only), so no shared cache.
 */
export async function songpraiseResponse(read: () => Promise<unknown>): Promise<Response> {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    return Response.json(await read(), { headers });
  } catch (error) {
    if (error instanceof UnauthorizedError) return new Response(null, { status: 401, headers });
    if (error instanceof ForbiddenError) return new Response(null, { status: 403, headers });
    console.error("[songpraise] Request failed:", error);
    // SongPraise did not answer or answered something else: the dialog offers to try again.
    return new Response(null, { status: 502, headers });
  }
}
