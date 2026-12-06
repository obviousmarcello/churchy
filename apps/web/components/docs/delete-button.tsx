"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Button } from "@churchy/ui";
import { useT } from "@/i18n/client";
import type { PolicyResult } from "@/server/policy";

/** Delete a file or an empty folder: asks once, then refreshes the page. */
export function DeleteButton({
  run,
  label,
  testId,
  redirectTo,
}: {
  run: () => Promise<PolicyResult<"ok" | "conflict">>;
  label: string;
  testId: string;
  redirectTo?: string;
}) {
  const t = useT("munkater.docs.delete");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      {asking ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("confirm")}>
          <Button
            type="button"
            variant="danger"
            disabled={pending}
            data-testid={`${testId}-confirm`}
            onClick={() =>
              start(async () => {
                const result = await run();
                if (result.ok && result.value === "ok") {
                  if (redirectTo === undefined) router.refresh();
                  else router.push(redirectTo);
                } else setFailed(true);
                setAsking(false);
              })
            }
          >
            {t("yes")}
          </Button>
          <Button type="button" variant="outline" onClick={() => setAsking(false)}>
            {t("no")}
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setFailed(false);
            setAsking(true);
          }}
          data-testid={testId}
        >
          {label}
        </Button>
      )}
      {failed ? (
        <Alert tone="danger" role="alert" title={t("failed")}>
          <p>{t("failedBody")}</p>
        </Alert>
      ) : null}
    </div>
  );
}
