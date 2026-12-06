"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Button } from "@churchy/ui";
import { useT } from "@/i18n/client";
import type { PolicyResult } from "@/server/policy";
import type { FillOutcome } from "@/server/rota-actions";

/**
 * *Hónap kitöltése* (D-67 AC2): puts the best-ranked candidates on every missing place of the
 * month and tells how many places were filled and how many nobody could take.
 */
export function FillMonthButton({
  fill,
  disabled,
}: {
  fill: () => Promise<PolicyResult<FillOutcome>>;
  /** Nothing is missing: the button has nothing to do. */
  disabled?: boolean;
}) {
  const t = useT("munkater.rota.fill");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{
    tone: "success" | "warning" | "danger";
    filled: number;
    unfilled: number;
  } | null>(null);

  return (
    <div className="flex flex-col items-end gap-2">
      <Button
        type="button"
        disabled={pending || disabled === true}
        data-testid="rota-fill"
        onClick={() =>
          start(async () => {
            const res = await fill();
            if (!res.ok || res.value.outcome !== "ok") {
              setResult({ tone: "danger", filled: 0, unfilled: 0 });
              return;
            }
            const { filled, unfilled } = res.value;
            setResult({ tone: unfilled > 0 ? "warning" : "success", filled, unfilled });
            router.refresh();
          })
        }
      >
        {t("button")}
      </Button>
      {result !== null ? (
        <div role="status" className="max-w-md" data-testid="rota-fill-result">
          <Alert
            tone={result.tone}
            title={result.tone === "danger" ? t("failed") : t("done", { count: result.filled })}
          >
            {result.tone === "danger" ? (
              <p>{t("failedBody")}</p>
            ) : result.unfilled > 0 ? (
              <p>{t("unfilled", { count: result.unfilled })}</p>
            ) : null}
          </Alert>
        </div>
      ) : null}
    </div>
  );
}
