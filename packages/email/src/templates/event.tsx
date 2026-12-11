import { defineTemplate, type TemplateSpec } from "../define";
import { whenOf } from "../params";

/**
 * Invitations and reminders of unified events (D-59). Like the music messages they carry only the
 * start time and a link: the title, place and guest list stay behind the sign-in, because private
 * and team events may name people.
 */
const spec: TemplateSpec = {
  values: (params) => ({ when: whenOf(params) ?? "" }),
  facts: (params, t) => {
    const when = whenOf(params);
    return when ? [{ label: t("labels.when"), value: when }] : [];
  },
};

/** The person was invited to an event (the link opens it with the answer buttons). */
export const EventInvitation = defineTemplate("event.invitation", spec);

/** The event the person was invited to (and did not decline) is near. */
export const EventReminder = defineTemplate("event.reminder", spec);
