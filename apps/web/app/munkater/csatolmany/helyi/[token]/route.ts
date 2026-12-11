import { openLocalAttachment } from "@/server/attachment-storage";

// Demo mode only: the browser's side of the in-memory attachment store, the target of the local
// signed links (HMAC-signed, expire after 5 minutes). Without demo mode, with a forged or an
// expired token this answers 404. Supports byte ranges so audio can seek (D-65 AC3).

const HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
} as const;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await params;
  const file = openLocalAttachment(decodeURIComponent(token));
  if (file === null) return new Response(null, { status: 404, headers: HEADERS });

  const headers: Record<string, string> = {
    ...HEADERS,
    "Content-Type": file.contentType,
    "Accept-Ranges": "bytes",
    "Content-Disposition": file.downloadName
      ? `attachment; filename*=UTF-8''${encodeURIComponent(file.downloadName)}`
      : "inline",
  };
  const size = file.bytes.byteLength;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range !== null && (range[1] !== "" || range[2] !== "")) {
    const start = range[1] === "" ? Math.max(0, size - Number(range[2])) : Number(range[1]);
    const end =
      range[1] === "" || range[2] === "" ? size - 1 : Math.min(Number(range[2]), size - 1);
    if (start > end || start >= size) {
      return new Response(null, {
        status: 416,
        headers: { ...headers, "Content-Range": `bytes */${size}` },
      });
    }
    return new Response(new Uint8Array(file.bytes.subarray(start, end + 1)), {
      status: 206,
      headers: {
        ...headers,
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": String(end - start + 1),
      },
    });
  }
  return new Response(new Uint8Array(file.bytes), {
    headers: { ...headers, "Content-Length": String(size) },
  });
}
