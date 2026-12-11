import { defineTemplate, type TemplateSpec } from "../define";
import { whenOf } from "../params";

/** Service assignments (SDD §18): the date comes from `startsAt`, formatted by `@churchy/hu`. */
const spec: TemplateSpec = {
  values: (params) => ({ when: whenOf(params) ?? "" }),
  facts: (params, t) => {
    const when = whenOf(params);
    return when ? [{ label: t("labels.when"), value: when }] : [];
  },
};

/** Accept / decline in one tap, from the email, without signing in (D-67 AC2). */
const answerLinks: NonNullable<TemplateSpec["secondary"]> = [
  { param: "acceptLink", label: (t) => t("assignment.links.accept") },
  { param: "declineLink", label: (t) => t("assignment.links.decline") },
];

/** The person was assigned to a service. */
export const AssignmentRequested = defineTemplate("assignment.requested", {
  ...spec,
  secondary: answerLinks,
});

/** A colleague asks the person to take over their assignment. */
export const AssignmentSwapRequested = defineTemplate("assignment.swapRequested", spec);

/** The swap was accepted. */
export const AssignmentSwapAccepted = defineTemplate("assignment.swapAccepted", spec);

/** Reminder 3 days and 1 day before a duty (D-67 AC4); a pending one carries the answer links. */
export const AssignmentReminder = defineTemplate("assignment.reminder", {
  ...spec,
  secondary: answerLinks,
});

/** The person declined a duty: the team leader is told (SDD §24.4). The reason stays in the app. */
export const AssignmentDeclined = defineTemplate("assignment.declined", spec);

/** A member asked for a swap: the team leader is told (D-67 AC3). */
export const AssignmentSwapLeader = defineTemplate("assignment.swapLeader", spec);
