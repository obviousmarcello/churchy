"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Button, Select } from "@churchy/ui";
import { useT } from "@/i18n/client";
import type { PolicyResult } from "@/server/policy";

type Outcome = PolicyResult<"ok" | "invalid" | "notFound">;

export interface MoveTarget {
  id: string;
  /** Date, time and place of the occurrence, formatted on the server. */
  label: string;
}

/**
 * *Áthelyezés* (D-63 AC2): moves the plan and its assignments from a cancelled or moved service
 * to another one in a single action. A moved service offers its new time, a cancelled one the
 * next services that have no plan yet.
 */
export function PlanMove({
  targets,
  move,
}: {
  targets: readonly MoveTarget[];
  move: (occurrenceId: string) => Promise<Outcome>;
}) {
  const t = useT("munkater.serviceLifecycle.move");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [target, setTarget] = useState(targets.length === 1 ? (targets[0]?.id ?? "") : "");
  const [failed, setFailed] = useState(false);

  if (targets.length === 0) return <p className="text-muted">{t("noTarget")}</p>;
  return (
    <div className="flex flex-wrap items-end gap-2" data-testid="plan-move">
      {targets.length === 1 ? (
        <p className="m-0 font-semibold">
          {t("target")}: {targets[0]?.label}
        </p>
      ) : (
        <div className="min-w-64 flex-1">
          <Select
            label={t("target")}
            value={target}
            placeholder={t("target")}
            onChange={(e) => setTarget(e.target.value)}
            options={targets.map((o) => ({ value: o.id, label: o.label }))}
          />
        </div>
      )}
      <Button
        type="button"
        disabled={pending || target === ""}
        data-testid="plan-move-submit"
        onClick={() =>
          start(async () => {
            setFailed(false);
            const result = await move(target);
            if (result.ok && result.value === "ok") router.refresh();
            else setFailed(true);
          })
        }
      >
        {t("action")}
      </Button>
      {failed ? (
        <Alert tone="danger" title={t("failedTitle")}>
          <p>{t("failedBody")}</p>
        </Alert>
      ) : null}
    </div>
  );
}
