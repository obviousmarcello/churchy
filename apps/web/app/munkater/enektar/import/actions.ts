"use server";

import { revalidatePath } from "next/cache";
import { getT } from "@/i18n/server";
import { MAX_IMPORT_BYTES, type Decision, type SongImportPreview } from "@/lib/worship/song-import/types";
import { musicTenant } from "@/server/music/policy";
import { withPolicy } from "@/server/policy";
import { getRequestRepositories } from "@/server/repositories";
import {
  previewSongImport,
  runSongImport,
  type SongImportSummary,
} from "@/server/song-import";

/**
 * Song CSV import (D-64 AC3). Both steps run `music.song.manage` through `withPolicy`: the
 * preview parses the file and writes nothing; the confirm parses it again (the client only
 * sends the file and the user's per-row decisions) and writes through `SongRepo`.
 */

export type PreviewState =
  | { status: "ok"; preview: SongImportPreview }
  | { status: "error"; error: "noFile" | "tooBig" };

export type ConfirmState =
  | { status: "ok"; summary: SongImportSummary }
  | { status: "error"; error: "noFile" | "tooBig" | "badDecisions" };

async function readFile(formData: FormData): Promise<Uint8Array | "noFile" | "tooBig"> {
  const value = formData.get("file");
  if (!(value instanceof File) || value.size === 0) return "noFile";
  if (value.size > MAX_IMPORT_BYTES) return "tooBig";
  return new Uint8Array(await value.arrayBuffer());
}

export const previewImportAction = withPolicy(
  "music.song.manage",
  musicTenant,
  async (scope, formData: FormData): Promise<PreviewState> => {
    const bytes = await readFile(formData);
    if (typeof bytes === "string") return { status: "error", error: bytes };
    const repos = await getRequestRepositories();
    return { status: "ok", preview: await previewSongImport(repos, scope.ctx, bytes) };
  },
);

const DECISIONS: readonly Decision[] = ["skip", "update", "create"];

/** `{"<line>": "skip" | "update" | "create"}` from the form; null when it is malformed. */
function readDecisions(formData: FormData): Map<number, Decision> | null {
  const raw = formData.get("decisions");
  if (typeof raw !== "string") return new Map();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const out = new Map<number, Decision>();
    for (const [line, decision] of Object.entries(parsed)) {
      const n = Number(line);
      if (!Number.isInteger(n) || !DECISIONS.includes(decision as Decision)) return null;
      out.set(n, decision as Decision);
    }
    return out;
  } catch {
    return null;
  }
}

export const confirmImportAction = withPolicy(
  "music.song.manage",
  musicTenant,
  async (scope, formData: FormData): Promise<ConfirmState> => {
    const bytes = await readFile(formData);
    if (typeof bytes === "string") return { status: "error", error: bytes };
    const decisions = readDecisions(formData);
    if (decisions === null) return { status: "error", error: "badDecisions" };
    const [repos, t] = await Promise.all([getRequestRepositories(), getT("munkater.songImport")]);
    const summary = await runSongImport(repos, scope.ctx, bytes, decisions, t("arrangementName"));
    revalidatePath("/munkater/enektar");
    return { status: "ok", summary };
  },
);
