"use client";

import { useState } from "react";
import { Button } from "@churchy/ui";

type CopyState = "idle" | "copied" | "failed";

/**
 * A copy-ready snippet: the text stays visible and selectable, so without JavaScript or clipboard
 * access it can still be copied by hand. The outcome is announced in a polite live region.
 */
export function SnippetCopy({
  value,
  copyLabel,
  copiedLabel,
  failedLabel,
  testId,
}: {
  value: string;
  copyLabel: string;
  copiedLabel: string;
  failedLabel: string;
  testId: string;
}) {
  const [state, setState] = useState<CopyState>("idle");

  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <pre
        className="m-0 overflow-x-auto rounded-md border border-border bg-surface-raised p-3 text-fs-2 whitespace-pre-wrap break-all"
        data-testid={`${testId}-code`}
      >
        <code>{value}</code>
      </pre>
      <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button variant="secondary" size="sm" onClick={copy} data-testid={`${testId}-copy`}>
          {copyLabel}
        </Button>
        <span role="status" className="text-fs-2 text-muted" data-testid={`${testId}-status`}>
          {state === "copied" ? copiedLabel : state === "failed" ? failedLabel : null}
        </span>
      </span>
    </div>
  );
}
