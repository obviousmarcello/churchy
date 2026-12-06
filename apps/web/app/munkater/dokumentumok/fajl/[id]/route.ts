import { readFile } from "node:fs/promises";
import path from "node:path";
import { notFound } from "next/navigation";
import { getDocsEnv, readableFile, readableFolder } from "@/server/docs";
import { logDocDownload } from "@/server/docs-audit";

/**
 * Download of a library file (D-79). 404 unless the actor may read the file's folder
 * (`docs.folder.read`) and the module is on; every download is audit-logged (D-75 AC1).
 * Phase A: the stored object is the demo placeholder PDF, the name and size are the file's own.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const env = await getDocsEnv();
  const file = await readableFile(env, id);
  const folder = readableFolder(env, file.folderId);
  const bytes = await readFile(
    path.join(process.cwd(), "public", "demo", "minta-dokumentum.pdf"),
  ).catch(() => null);
  if (bytes === null) notFound();
  await logDocDownload({
    tenantId: env.tenantId,
    fileId: file.id,
    folderId: folder.id,
    personId: env.me?.personId ?? "",
    restricted: folder.restricted,
    at: env.now.toISOString(),
  });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
