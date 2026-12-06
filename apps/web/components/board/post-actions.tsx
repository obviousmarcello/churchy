"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Alert, Badge, Button } from "@churchy/ui";
import { useT } from "@/i18n/client";
import type { BoardOutcome } from "@/server/board-actions";
import type { PolicyResult } from "@/server/policy";

type Outcome = Promise<PolicyResult<BoardOutcome>>;

/**
 * The reader's side of a post (D-80): opening it records the read; a post that asks for it also
 * shows *Elolvastam*, which confirms. The receipt is written by a policy-wrapped action, never
 * while rendering.
 */
export function ReadReceipt({
  markRead,
  needsConfirmation,
  confirmed,
}: {
  markRead: (confirm: boolean) => Outcome;
  needsConfirmation: boolean;
  confirmed: boolean;
}) {
  const t = useT("munkater.board.read");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState(confirmed);
  const [failed, setFailed] = useState(false);
  const sent = useRef(false);

  // Opening the post counts as read (once per visit).
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    void markRead(false);
  }, [markRead]);

  if (!needsConfirmation) return null;
  if (done) {
    return (
      <p className="m-0" data-testid="board-confirmed">
        <Badge tone="success">{t("confirmed")}</Badge>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2" data-testid="board-confirm">
      <p className="m-0 text-muted">{t("asked")}</p>
      <div>
        <Button
          type="button"
          disabled={pending}
          data-testid="board-confirm-button"
          onClick={() =>
            start(async () => {
              setFailed(false);
              const result = await markRead(true);
              if (result.ok && result.value === "ok") {
                setDone(true);
                router.refresh();
              } else {
                setFailed(true);
              }
            })
          }
        >
          {t("confirm")}
        </Button>
      </div>
      {failed ? (
        <Alert tone="danger" title={t("failed")}>
          <p>{t("failedBody")}</p>
        </Alert>
      ) : null}
    </div>
  );
}

/** *Közzététel* of a draft and *Archiválás* of a published post, for those who manage it. */
export function PostActions({
  status,
  publish,
  archive,
}: {
  status: "draft" | "published" | "archived";
  publish: () => Outcome;
  archive: () => Outcome;
}) {
  const t = useT("munkater.board.actions");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  if (status === "archived") return null;
  const run = (action: () => Outcome) =>
    start(async () => {
      setFailed(false);
      const result = await action();
      if (result.ok && result.value === "ok") router.refresh();
      else setFailed(true);
    });
  return (
    <div className="flex flex-col gap-2">
      {status === "draft" ? (
        <Button
          type="button"
          disabled={pending}
          data-testid="board-publish"
          onClick={() => run(publish)}
        >
          {t("publish")}
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          data-testid="board-archive"
          onClick={() => run(archive)}
        >
          {t("archive")}
        </Button>
      )}
      {failed ? (
        <Alert tone="danger" title={status === "draft" ? t("publishFailed") : t("archiveFailed")}>
          <p>{status === "draft" ? t("publishFailedBody") : t("archiveFailedBody")}</p>
        </Alert>
      ) : null}
    </div>
  );
}
