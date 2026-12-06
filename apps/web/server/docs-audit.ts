import { getRequestDemoSessionId } from "@/server/repositories";

/**
 * Demo stand-in for the audit log of document downloads (D-75 AC1, NFR-17): every download of a
 * file of the internal library is one entry with the file and folder ids, the person and the
 * time, never the content or the title. The real `audit_log` is the BE part. Kept per demo session.
 */
export interface DocDownload {
  readonly id: string;
  readonly sessionId: string | null;
  readonly tenantId: string;
  readonly fileId: string;
  readonly folderId: string;
  readonly personId: string;
  readonly restricted: boolean;
  readonly at: string;
}

const g = globalThis as { __churchyDocAudit?: DocDownload[] };
const store = (g.__churchyDocAudit ??= []);
const MAX = 1000;

export async function logDocDownload(
  entry: Omit<DocDownload, "id" | "sessionId">,
): Promise<DocDownload> {
  const sessionId = await getRequestDemoSessionId();
  const row = { ...entry, sessionId, id: `dl-${store.length + 1}-${Date.parse(entry.at)}` };
  store.push(row);
  if (store.length > MAX) store.splice(0, store.length - MAX);
  return row;
}

/** The downloads of one folder, newest first. */
export async function downloadsOfFolder(
  tenantId: string,
  folderId: string,
): Promise<DocDownload[]> {
  const sessionId = await getRequestDemoSessionId();
  return store
    .filter((r) => r.sessionId === sessionId && r.tenantId === tenantId && r.folderId === folderId)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
