"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { DownloadIcon, UploadIcon } from "lucide-react";

import { Button, buttonVariants } from "@/components/music/ui/button";
import { Card } from "@/components/music/ui/card";
import { Input } from "@/components/music/ui/input";
import { NativeSelect } from "@/components/music/ui/native-select";
import { useT } from "@/i18n/client";
import type {
  Decision,
  ImportIssue,
  PreviewRow,
  SongImportPreview,
} from "@/lib/worship/song-import/types";
import type { SongImportSummary } from "@/server/song-import";
import { confirmImportAction, previewImportAction } from "./actions";

type Step =
  | { step: "choose"; error: string | null }
  | { step: "preview"; preview: SongImportPreview; decisions: Record<number, Decision> }
  | { step: "done"; summary: SongImportSummary };

/** Upload → preview with duplicate decisions → confirm → summary (D-64 AC3). */
export function ImportWizard() {
  const t = useT("munkater.songImport");
  const [state, setState] = useState<Step>({ step: "choose", error: null });
  const [file, setFile] = useState<File | null>(null);
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const reset = () => {
    setFile(null);
    if (input.current) input.current.value = "";
    setState({ step: "choose", error: null });
  };

  const sendFile = (extra?: Record<string, string>) => {
    const form = new FormData();
    form.set("file", file!);
    for (const [k, v] of Object.entries(extra ?? {})) form.set(k, v);
    return form;
  };

  const preview = () => {
    if (file === null) {
      setState({ step: "choose", error: t("errors.noFile") });
      return;
    }
    startTransition(async () => {
      const result = await previewImportAction(sendFile());
      if (!result.ok) return setState({ step: "choose", error: t("errors.forbidden") });
      if (result.value.status === "error") {
        return setState({ step: "choose", error: t(`errors.${result.value.error}`) });
      }
      const decisions: Record<number, Decision> = {};
      for (const row of result.value.preview.rows) decisions[row.line] = row.defaultDecision;
      setState({ step: "preview", preview: result.value.preview, decisions });
    });
  };

  const confirm = (decisions: Record<number, Decision>) => {
    startTransition(async () => {
      const result = await confirmImportAction(sendFile({ decisions: JSON.stringify(decisions) }));
      if (!result.ok) return setState({ step: "choose", error: t("errors.forbidden") });
      if (result.value.status === "error") {
        return setState({ step: "choose", error: t(`errors.${result.value.error}`) });
      }
      setState({ step: "done", summary: result.value.summary });
    });
  };

  if (state.step === "done") {
    return <Summary summary={state.summary} onAgain={reset} />;
  }

  if (state.step === "preview") {
    return (
      <Preview
        preview={state.preview}
        decisions={state.decisions}
        pending={pending}
        onChange={(decisions) => setState({ ...state, decisions })}
        onConfirm={() => confirm(state.decisions)}
        onCancel={reset}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <p className="max-w-prose text-fs-3 text-muted">{t("lead")}</p>
      <Card>
        <h2 className="text-fs-4 font-semibold">{t("template.title")}</h2>
        <p className="text-fs-3 text-muted">{t("template.hint")}</p>
        <div>
          <a
            href="/munkater/enektar/import/sablon"
            download
            className={buttonVariants({ variant: "outline" })}
          >
            <DownloadIcon />
            {t("template.download")}
          </a>
        </div>
      </Card>
      <Card>
        <h2 className="text-fs-4 font-semibold">{t("upload.title")}</h2>
        <label className="flex flex-col gap-1 text-fs-3">
          <span>{t("upload.label")}</span>
          <Input
            ref={input}
            type="file"
            accept=".csv,.txt,text/csv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <span className="text-muted">{t("upload.hint")}</span>
        </label>
        {state.error !== null && (
          <p role="alert" className="text-fs-3 text-danger">
            {state.error}
          </p>
        )}
        <div>
          <Button onClick={preview} disabled={pending || file === null}>
            <UploadIcon />
            {pending ? t("upload.busy") : t("upload.preview")}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function IssueText({ issue }: { issue: ImportIssue }) {
  const t = useT("munkater.songImport");
  const text = issue.message ?? t(`issues.${issue.code}`, issue.params ?? {});
  return (
    <li className={issue.severity === "error" ? "text-danger" : "text-muted"}>
      {issue.column !== null && <strong className="font-medium">{issue.column}: </strong>}
      {text}
    </li>
  );
}

function Preview({
  preview,
  decisions,
  pending,
  onChange,
  onConfirm,
  onCancel,
}: {
  preview: SongImportPreview;
  decisions: Record<number, Decision>;
  pending: boolean;
  onChange: (decisions: Record<number, Decision>) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useT("munkater.songImport");
  const { counts } = preview;
  const toWrite = useMemo(
    () =>
      preview.rows.filter(
        (r) => r.status !== "error" && (decisions[r.line] ?? r.defaultDecision) !== "skip",
      ).length,
    [preview.rows, decisions],
  );
  const hasFileError = preview.fileIssues.some((i) => i.severity === "error");
  const duplicateRows = preview.rows.filter((r) => r.duplicate !== null && r.status !== "error");

  const setAll = (decision: Decision) => {
    const next = { ...decisions };
    for (const row of duplicateRows) next[row.line] = decision;
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6">
      <h2 className="text-fs-4 font-semibold">{t("preview.heading")}</h2>
      <p aria-live="polite" className="text-fs-3">
        {t("preview.counts", counts)}
      </p>
      {preview.newHymnals.length > 0 && (
        <p className="text-fs-3 text-muted">
          {t("preview.newHymnals", { names: preview.newHymnals.join(", ") })}
        </p>
      )}
      {preview.fileIssues.length > 0 && (
        <ul className="list-disc pl-5 text-fs-3">
          {preview.fileIssues.map((issue, i) => (
            <IssueText key={i} issue={issue} />
          ))}
        </ul>
      )}
      {duplicateRows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-fs-3">
          <span>{t("preview.bulk")}</span>
          <Button variant="outline" size="sm" onClick={() => setAll("skip")}>
            {t("decision.skip")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAll("update")}>
            {t("decision.update")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAll("create")}>
            {t("decision.create")}
          </Button>
        </div>
      )}
      {preview.rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-fs-3">
            <caption className="sr-only">{t("preview.heading")}</caption>
            <thead>
              <tr className="border-b border-border-strong">
                <th scope="col" className="py-1 pr-3 font-medium">
                  {t("columns.line")}
                </th>
                <th scope="col" className="py-1 pr-3 font-medium">
                  {t("columns.title")}
                </th>
                <th scope="col" className="py-1 pr-3 font-medium">
                  {t("columns.hymnal")}
                </th>
                <th scope="col" className="py-1 pr-3 font-medium">
                  {t("columns.key")}
                </th>
                <th scope="col" className="py-1 pr-3 font-medium">
                  {t("columns.status")}
                </th>
                <th scope="col" className="py-1 pr-3 font-medium">
                  {t("columns.decision")}
                </th>
                <th scope="col" className="py-1 font-medium">
                  {t("columns.problems")}
                </th>
              </tr>
            </thead>
            <tbody>
              {preview.rows.map((row) => (
                <PreviewLine
                  key={row.line}
                  row={row}
                  decision={decisions[row.line] ?? row.defaultDecision}
                  onDecision={(d) => onChange({ ...decisions, [row.line]: d })}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={onConfirm} disabled={pending || hasFileError || toWrite === 0}>
          {pending ? t("preview.busy") : t("preview.confirm", { count: toWrite })}
        </Button>
        <Button variant="outline" onClick={onCancel} disabled={pending}>
          {t("preview.cancel")}
        </Button>
      </div>
    </div>
  );
}

function PreviewLine({
  row,
  decision,
  onDecision,
}: {
  row: PreviewRow;
  decision: Decision;
  onDecision: (decision: Decision) => void;
}) {
  const t = useT("munkater.songImport");
  const blocked = row.status === "error";
  const problems = [...row.issues];
  return (
    <tr className="border-b border-border align-top">
      <td className="py-1 pr-3 tabular-nums">{row.line}</td>
      <td className="py-1 pr-3">
        {row.title === "" ? <span className="text-muted">{t("preview.noTitle")}</span> : row.title}
        {row.duplicate !== null && (
          <div className="text-muted">
            {t(`duplicate.${row.duplicate.reason}`, { title: row.duplicate.title })}
          </div>
        )}
      </td>
      <td className="py-1 pr-3">{row.hymnal ?? ""}</td>
      <td className="py-1 pr-3">{row.key ?? ""}</td>
      <td className="py-1 pr-3">{t(`status.${row.status}`)}</td>
      <td className="py-1 pr-3">
        <NativeSelect
          aria-label={t("columns.decisionFor", { line: row.line })}
          value={blocked ? "skip" : decision}
          disabled={blocked}
          onChange={(e) => onDecision(e.target.value as Decision)}
        >
          <option value="skip">{t("decision.skip")}</option>
          {row.duplicate !== null && <option value="update">{t("decision.update")}</option>}
          <option value="create">{t("decision.create")}</option>
        </NativeSelect>
      </td>
      <td className="py-1">
        {problems.length > 0 && (
          <ul className="list-disc pl-4">
            {problems.map((issue, i) => (
              <IssueText key={i} issue={issue} />
            ))}
          </ul>
        )}
      </td>
    </tr>
  );
}

function Summary({ summary, onAgain }: { summary: SongImportSummary; onAgain: () => void }) {
  const t = useT("munkater.songImport");
  const problems = summary.details.filter((d) => d.outcome === "failed");
  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6">
      <h2 className="text-fs-4 font-semibold">{t("summary.heading")}</h2>
      <ul className="list-disc pl-5 text-fs-3" aria-live="polite">
        <li>{t("summary.created", { count: summary.created })}</li>
        <li>{t("summary.updated", { count: summary.updated })}</li>
        <li>{t("summary.skipped", { count: summary.skipped })}</li>
        <li>{t("summary.failed", { count: summary.failed })}</li>
        {summary.newHymnals.length > 0 && (
          <li>{t("summary.newHymnals", { names: summary.newHymnals.join(", ") })}</li>
        )}
      </ul>
      {problems.length > 0 && (
        <div className="flex flex-col gap-1 text-fs-3">
          <h3 className="font-medium">{t("summary.failedRows")}</h3>
          <ul className="list-disc pl-5 text-danger">
            {problems.map((p) => (
              <li key={p.line}>
                {t("summary.failedRow", {
                  line: p.line,
                  title: p.title,
                  reason: t(`summary.reasons.${p.reason ?? "unknown"}`),
                })}
              </li>
            ))}
          </ul>
          <p className="text-muted">{t("summary.notAtomic")}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Link href="/munkater/enektar" className={buttonVariants()}>
          {t("summary.toLibrary")}
        </Link>
        <Button variant="outline" onClick={onAgain}>
          {t("summary.again")}
        </Button>
      </div>
    </div>
  );
}
