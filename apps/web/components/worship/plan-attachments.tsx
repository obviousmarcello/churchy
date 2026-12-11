"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import { Alert, Badge, Button, Checkbox, Input } from "@churchy/ui";
import { ATTACHMENT_ACCEPT, previewKind } from "@/lib/attachments/file-types";
import { useT } from "@/i18n/client";
import type { PolicyResult } from "@/server/policy";
import type { AttachmentView } from "@/server/attachments";

type Outcome = PolicyResult<"ok" | "invalid" | "notFound">;

/** One version row: the view plus the strings the server formatted (Hungarian date, name, size). */
export interface AttachmentRow extends AttachmentView {
  when: string;
  by: string;
  size: string | null;
}

/** The plan itself or one of its items, with every version of its attachments (newest first per label). */
export interface AttachmentGroup {
  /** Null: the plan; else the plan item. */
  itemId: string | null;
  title: string;
  rows: readonly AttachmentRow[];
}

const fileUrl = (planId: string, id: string, download = false) =>
  `/munkater/csatolmany/${id}?terv=${planId}${download ? "&letoltes=1" : ""}`;

/**
 * Attachments of a plan and its items (D-65): newest version per label with its history, inline
 * preview (PDF, image, audio, ChordPro text), upload with the mandatory rights confirmation, and
 * takedown for leaders. Files are only reached through the permission-checked download route that
 * redirects to a 5-minute signed URL; nothing here holds a storage key.
 */
export function PlanAttachments({
  planId,
  groups,
  mayUpload,
  mayTakedown,
  deleteVersion,
  takedown,
}: {
  planId: string;
  groups: readonly AttachmentGroup[];
  mayUpload: boolean;
  mayTakedown: boolean;
  deleteVersion: (planId: string, attachmentId: string) => Promise<Outcome>;
  takedown: (planId: string, attachmentId: string, reason: string) => Promise<Outcome>;
}) {
  const t = useT("munkater.attachments");
  const empty = groups.every((g) => g.rows.length === 0);
  return (
    <div className="flex flex-col gap-4" data-testid="plan-attachments">
      {empty && !mayUpload ? <p className="text-muted">{t("empty")}</p> : null}
      {groups.map((group) => (
        <GroupBlock
          key={group.itemId ?? "plan"}
          planId={planId}
          group={group}
          mayUpload={mayUpload}
          mayTakedown={mayTakedown}
          deleteVersion={deleteVersion}
          takedown={takedown}
        />
      ))}
    </div>
  );
}

function GroupBlock({
  planId,
  group,
  mayUpload,
  mayTakedown,
  deleteVersion,
  takedown,
}: {
  planId: string;
  group: AttachmentGroup;
  mayUpload: boolean;
  mayTakedown: boolean;
  deleteVersion: (planId: string, attachmentId: string) => Promise<Outcome>;
  takedown: (planId: string, attachmentId: string, reason: string) => Promise<Outcome>;
}) {
  const t = useT("munkater.attachments");
  // newest version per label, then the older ones of that label
  const labels = [...new Set(group.rows.map((r) => r.label))];
  if (group.rows.length === 0 && !mayUpload) return null;
  return (
    <section
      className="rounded-card border border-hairline bg-surface-raised p-3 shadow-xs"
      data-testid="attachment-group"
    >
      <h3 className="font-semibold">{group.title}</h3>
      {group.rows.length === 0 ? <p className="text-muted">{t("noneYet")}</p> : null}
      <ul className="mt-2 flex flex-col gap-3">
        {labels.map((label) => {
          const versions = group.rows
            .filter((r) => r.label === label)
            .sort((a, b) => b.version - a.version);
          const [latest, ...older] = versions;
          if (latest === undefined) return null;
          return (
            <li key={label} data-testid="attachment" className="flex flex-col gap-2">
              <VersionRow
                planId={planId}
                row={latest}
                current
                mayDelete={mayUpload}
                mayTakedown={mayTakedown}
                deleteVersion={deleteVersion}
                takedown={takedown}
              />
              {older.length > 0 ? (
                <details data-testid="attachment-history">
                  <summary className="cursor-pointer text-muted">
                    {t("history", { count: older.length })}
                  </summary>
                  <ul className="mt-2 flex flex-col gap-2 border-l-2 border-hairline pl-3">
                    {older.map((row) => (
                      <li key={row.id}>
                        <VersionRow
                          planId={planId}
                          row={row}
                          current={false}
                          mayDelete={mayUpload}
                          mayTakedown={mayTakedown}
                          deleteVersion={deleteVersion}
                          takedown={takedown}
                        />
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
      {mayUpload ? <UploadForm planId={planId} itemId={group.itemId} knownLabels={labels} /> : null}
    </section>
  );
}

function VersionRow({
  planId,
  row,
  current,
  mayDelete,
  mayTakedown,
  deleteVersion,
  takedown,
}: {
  planId: string;
  row: AttachmentRow;
  current: boolean;
  mayDelete: boolean;
  mayTakedown: boolean;
  deleteVersion: (planId: string, attachmentId: string) => Promise<Outcome>;
  takedown: (planId: string, attachmentId: string, reason: string) => Promise<Outcome>;
}) {
  const t = useT("munkater.attachments");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [showPreview, setShowPreview] = useState(false);
  const [takingDown, setTakingDown] = useState(false);
  const [reason, setReason] = useState("");
  const [failed, setFailed] = useState(false);
  const isFile = row.url === null;
  const preview = isFile && !row.disabled ? previewKind(row.mimeType) : null;

  const run = (fn: () => Promise<Outcome>) =>
    start(async () => {
      setFailed(false);
      const result = await fn();
      if (result.ok && result.value === "ok") router.refresh();
      else setFailed(true);
    });

  return (
    <div
      className="flex flex-col gap-2"
      data-testid="attachment-version"
      data-version={row.version}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{row.label}</span>
        {row.part ? <Badge>{row.part}</Badge> : null}
        <Badge tone={current ? "success" : "neutral"}>
          {t("version", { version: row.version })}
        </Badge>
        {row.disabled ? <Badge tone="danger">{t("takedown.badge")}</Badge> : null}
        <span className="text-muted">
          {t("meta", { name: row.by, when: row.when })}
          {row.size ? ` · ${row.size}` : ""}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {row.disabled ? (
          <span className="text-muted">{t("takedown.disabledHint")}</span>
        ) : isFile ? (
          <>
            {preview !== null ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-expanded={showPreview}
                onClick={() => setShowPreview((v) => !v)}
              >
                {showPreview ? t("preview.hide") : t("preview.show")}
              </Button>
            ) : null}
            <a
              className="underline"
              href={fileUrl(planId, row.id, true)}
              rel="nofollow noindex noreferrer"
            >
              {t("download")}
            </a>
          </>
        ) : (
          <a
            className="underline"
            href={row.url ?? undefined}
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            {t("openLink")}
          </a>
        )}
        {mayDelete ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => run(() => deleteVersion(planId, row.id))}
          >
            {t("delete")}
          </Button>
        ) : null}
        {mayTakedown && isFile && !row.disabled ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => setTakingDown((v) => !v)}
          >
            {t("takedown.action")}
          </Button>
        ) : null}
      </div>
      {takingDown ? (
        <div className="flex flex-wrap items-end gap-2" data-testid="attachment-takedown">
          <div className="min-w-64 flex-1">
            <Input
              label={t("takedown.reason")}
              help={t("takedown.help")}
              value={reason}
              maxLength={300}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <Button
            type="button"
            disabled={pending}
            onClick={() => run(() => takedown(planId, row.id, reason))}
          >
            {t("takedown.confirm")}
          </Button>
        </div>
      ) : null}
      {failed ? (
        <Alert tone="danger" title={t("failedTitle")}>
          <p>{t("failedBody")}</p>
        </Alert>
      ) : null}
      {showPreview && preview !== null ? (
        <Preview kind={preview} url={fileUrl(planId, row.id)} label={row.label} />
      ) : null}
    </div>
  );
}

/** Inline preview. Each open asks the download route again, so the signed URL is always fresh. */
function Preview({
  kind,
  url,
  label,
}: {
  kind: NonNullable<ReturnType<typeof previewKind>>;
  url: string;
  label: string;
}) {
  const t = useT("munkater.attachments.preview");
  if (kind === "pdf") {
    return (
      <iframe
        src={url}
        title={label}
        className="h-[32rem] w-full rounded-card border border-hairline bg-surface"
        data-testid="attachment-preview-pdf"
      />
    );
  }
  if (kind === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a private, short-lived signed URL
      <img
        src={url}
        alt={label}
        className="max-h-[32rem] max-w-full rounded-card border border-hairline"
        data-testid="attachment-preview-image"
      />
    );
  }
  if (kind === "audio") {
    // the browser seeks with range requests against the signed URL
    return (
      <audio
        controls
        preload="none"
        src={url}
        className="w-full"
        data-testid="attachment-preview-audio"
      >
        {t("audioFallback")}
      </audio>
    );
  }
  return <TextPreview url={url} />;
}

function TextPreview({ url }: { url: string }) {
  const t = useT("munkater.attachments.preview");
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(url, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error("failed"))))
      .then((body) => live && setText(body.slice(0, 200_000)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [url]);
  if (failed) return <p className="text-muted">{t("failed")}</p>;
  if (text === null) return <p className="text-muted">{t("loading")}</p>;
  return (
    <pre
      className="max-h-[32rem] overflow-auto rounded-card border border-hairline bg-surface p-3 whitespace-pre-wrap"
      data-testid="attachment-preview-text"
    >
      {text}
    </pre>
  );
}

function UploadForm({
  planId,
  itemId,
  knownLabels,
}: {
  planId: string;
  itemId: string | null;
  knownLabels: readonly string[];
}) {
  const t = useT("munkater.attachments.upload");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [label, setLabel] = useState("");
  const [rights, setRights] = useState(false);
  const superseding = knownLabels.includes(label.trim());

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setError(null);
    setDone(false);
    const data = new FormData(form);
    const file = data.get("file");
    const hasFile = file instanceof File && file.size > 0;
    const hasUrl = String(data.get("url") ?? "").trim() !== "";
    if (label.trim() === "") return setError(t("errors.label"));
    if (hasFile === hasUrl) return setError(t("errors.source"));
    if (!rights) return setError(t("errors.rights"));
    data.set("planId", planId);
    if (itemId !== null) data.set("itemId", itemId);
    setBusy(true);
    try {
      const response = await fetch("/munkater/csatolmany", { method: "POST", body: data });
      const body = (await response.json().catch(() => null)) as { status?: string } | null;
      if (response.ok && body?.status === "ok") {
        form.reset();
        setLabel("");
        setRights(false);
        setDone(true);
        router.refresh();
      } else {
        const known = [
          "rights",
          "type",
          "tooLarge",
          "blocked",
          "locked",
          "notFound",
          "unavailable",
        ];
        setError(
          t(
            `errors.${known.includes(body?.status ?? "") ? body?.status : "invalid"}` as "errors.invalid",
          ),
        );
      }
    } catch {
      setError(t("errors.invalid"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="mt-3 flex flex-col gap-2 border-t border-hairline pt-3"
      data-testid="attachment-upload"
    >
      <h4 className="font-semibold">{t("title")}</h4>
      <Input
        label={t("label")}
        help={superseding ? t("supersedes") : t("labelHelp")}
        name="label"
        value={label}
        maxLength={200}
        list={`labels-${itemId ?? "plan"}`}
        onChange={(e) => setLabel(e.target.value)}
      />
      <datalist id={`labels-${itemId ?? "plan"}`}>
        {knownLabels.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      <Input label={t("part")} name="part" maxLength={60} optionalLabel={t("optional")} />
      <Input
        label={t("file")}
        help={t("fileHelp")}
        name="file"
        type="file"
        accept={ATTACHMENT_ACCEPT}
        optionalLabel={t("optional")}
      />
      <Input
        label={t("url")}
        help={t("urlHelp")}
        name="url"
        type="url"
        optionalLabel={t("optional")}
      />
      <Checkbox
        name="rights"
        label={t("rights")}
        help={t("rightsHelp")}
        checked={rights}
        onChange={(e) => setRights(e.target.checked)}
      />
      {error ? (
        <Alert tone="danger" title={t("errorTitle")}>
          <p>{error}</p>
        </Alert>
      ) : null}
      {done ? <p role="status">{t("done")}</p> : null}
      <Button type="submit" disabled={busy} className="self-start">
        {busy ? t("uploading") : t("submit")}
      </Button>
    </form>
  );
}
