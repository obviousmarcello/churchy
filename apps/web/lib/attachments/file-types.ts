import type { Attachment } from "@churchy/contracts";

/**
 * File types of workspace attachments (D-65 AC1). The server decides the type from the file's
 * own bytes and name, never from the browser's `Content-Type`; the stored and served content
 * type always comes from this table (so an upload can never be served as HTML or SVG).
 */
export type AttachmentFileType = {
  kind: Attachment["kind"];
  mediaKind: "image" | "pdf" | "audio" | "other";
  mime: string;
  preview: "pdf" | "image" | "audio" | "chordpro" | null;
};

const TYPES = {
  pdf: { kind: "sheet_music", mediaKind: "pdf", mime: "application/pdf", preview: "pdf" },
  png: { kind: "image", mediaKind: "image", mime: "image/png", preview: "image" },
  jpg: { kind: "image", mediaKind: "image", mime: "image/jpeg", preview: "image" },
  webp: { kind: "image", mediaKind: "image", mime: "image/webp", preview: "image" },
  gif: { kind: "image", mediaKind: "image", mime: "image/gif", preview: "image" },
  mp3: { kind: "audio", mediaKind: "audio", mime: "audio/mpeg", preview: "audio" },
  m4a: { kind: "audio", mediaKind: "audio", mime: "audio/mp4", preview: "audio" },
  ogg: { kind: "audio", mediaKind: "audio", mime: "audio/ogg", preview: "audio" },
  wav: { kind: "audio", mediaKind: "audio", mime: "audio/wav", preview: "audio" },
  musicxml: {
    kind: "musicxml",
    mediaKind: "other",
    mime: "application/vnd.recordare.musicxml+xml",
    preview: null,
  },
  mxl: {
    kind: "musicxml",
    mediaKind: "other",
    mime: "application/vnd.recordare.musicxml",
    preview: null,
  },
  cho: { kind: "chord_chart", mediaKind: "other", mime: "text/plain", preview: "chordpro" },
  txt: { kind: "lyrics", mediaKind: "other", mime: "text/plain", preview: "chordpro" },
} as const satisfies Record<string, AttachmentFileType>;

export type AttachmentExtension = keyof typeof TYPES;

const EXTENSION_ALIASES: Record<string, AttachmentExtension> = {
  jpeg: "jpg",
  mpeg: "mp3",
  aac: "m4a",
  mp4: "m4a",
  oga: "ogg",
  xml: "musicxml",
  chordpro: "cho",
  crd: "cho",
  chopro: "cho",
};

/** The `accept` attribute of the file picker. */
export const ATTACHMENT_ACCEPT = Object.keys(TYPES)
  .concat(Object.keys(EXTENSION_ALIASES))
  .map((e) => `.${e}`)
  .join(",");

const startsWith = (bytes: Uint8Array, ...signature: number[]) =>
  signature.every((b, i) => bytes[i] === b);

/** Does the content match the type the extension claims? (PDF, PNG, JPEG, GIF, WebP, OGG, WAV, MP3/M4A.) */
function contentMatches(ext: AttachmentExtension, bytes: Uint8Array): boolean {
  switch (ext) {
    case "pdf": {
      // `%PDF-` within the first KiB, as readers accept it
      const head = Buffer.from(bytes.subarray(0, 1024)).toString("latin1");
      return head.includes("%PDF-");
    }
    case "png":
      return startsWith(bytes, 0x89, 0x50, 0x4e, 0x47);
    case "jpg":
      return startsWith(bytes, 0xff, 0xd8, 0xff);
    case "gif":
      return startsWith(bytes, 0x47, 0x49, 0x46, 0x38);
    case "webp":
      return (
        startsWith(bytes, 0x52, 0x49, 0x46, 0x46) &&
        startsWith(bytes.subarray(8), 0x57, 0x45, 0x42, 0x50)
      );
    case "ogg":
      return startsWith(bytes, 0x4f, 0x67, 0x67, 0x53);
    case "wav":
      return startsWith(bytes, 0x52, 0x49, 0x46, 0x46);
    case "mp3":
      return (
        startsWith(bytes, 0x49, 0x44, 0x33) ||
        (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)
      );
    case "m4a":
      return startsWith(bytes.subarray(4), 0x66, 0x74, 0x79, 0x70);
    case "mxl":
      return startsWith(bytes, 0x50, 0x4b); // a zip archive
    case "musicxml":
      return Buffer.from(bytes.subarray(0, 2048)).toString("utf8").includes("<score-");
    case "cho":
    case "txt":
      return !bytes.subarray(0, 4096).includes(0); // text, no NUL bytes
  }
}

/** The type of an uploaded file, or `null` when the name or the content does not fit any allowed type. */
export function detectAttachmentType(
  fileName: string,
  bytes: Uint8Array,
): (AttachmentFileType & { extension: AttachmentExtension }) | null {
  const raw = fileName.split(".").pop()?.toLowerCase() ?? "";
  const ext = (raw in TYPES ? raw : EXTENSION_ALIASES[raw]) as AttachmentExtension | undefined;
  if (ext === undefined || !(ext in TYPES)) return null;
  if (!contentMatches(ext, bytes)) return null;
  return { ...TYPES[ext], extension: ext };
}

/** What the inline preview shows, from the stored media (`mimeType`). */
export function previewKind(mimeType: string | null): AttachmentFileType["preview"] {
  if (mimeType === null) return null;
  for (const type of Object.values(TYPES)) if (type.mime === mimeType) return type.preview;
  return null;
}
