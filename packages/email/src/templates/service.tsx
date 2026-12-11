import { formatDateLong, formatTime } from "@churchy/hu";
import { defineTemplate, type TemplateSpec } from "../define";
import { numberOf, textOf, whenOf } from "../params";
import type { EmailParams } from "../types";

/**
 * Service lifecycle messages (D-63 AC2, D-68 AC3). Carry dates and counts only, never plan
 * content: the details stay in the Munkatér. The denomination's term for a service comes from
 * the message catalog (`{service.lower}` …).
 */

/** `2026. november 12., csütörtök, 18:00` of an instant param, or `null`. */
function whenOfParam(params: EmailParams, key: string): string | null {
  const value = textOf(params, key);
  if (value === null) return null;
  try {
    return `${formatDateLong(value)}, ${formatTime(value)}`;
  } catch {
    return null;
  }
}

const occurrenceSpec: TemplateSpec = {
  values: (params) => ({
    when: whenOf(params) ?? "",
    newWhen: whenOfParam(params, "newStartsAt") ?? "",
  }),
  facts: (params, t) => {
    const when = whenOf(params);
    const newWhen = whenOfParam(params, "newStartsAt");
    return [
      ...(when ? [{ label: t("labels.when"), value: when }] : []),
      ...(newWhen ? [{ label: t("labels.newWhen"), value: newWhen }] : []),
    ];
  },
};

/** A service with a plan or team was cancelled by a schedule exception. */
export const ServiceCancelled = defineTemplate("service.cancelled", occurrenceSpec);

/** A service with a plan or team was moved to another time. */
export const ServiceMoved = defineTemplate("service.moved", occurrenceSpec);

/**
 * The batched summary of the edits made to an approved plan: counts of added, removed and
 * reordered items and of key changes — never the item titles.
 */
export const ServicePlanChanged = defineTemplate("service.planChanged", {
  values: (params) => ({ when: whenOf(params) ?? "" }),
  facts: (params, t) => {
    const rows: [string, number | null][] = [
      ["labels.changeAdded", numberOf(params, "added")],
      ["labels.changeRemoved", numberOf(params, "removed")],
      ["labels.changeMoved", numberOf(params, "moved")],
      ["labels.changeKeys", numberOf(params, "keyChanges")],
    ];
    return rows.flatMap(([label, n]) =>
      n !== null && n > 0 ? [{ label: t(label), value: String(n) }] : [],
    );
  },
});
