import { defineTemplate, type TemplateSpec } from "../define";
import { numberOf, textOf, whenOf } from "../params";
import type { EmailParams, Translate } from "../types";

/** Room bookings (SDD §23). The decision label comes from the message catalog. */
const decisionLabel = (params: EmailParams, t: Translate) =>
  t(textOf(params, "decision") === "approved" ? "labels.approved" : "labels.rejected");

const decisionSpec: TemplateSpec = {
  values: (params, t) => ({ decision: decisionLabel(params, t) }),
  facts: (params, t) => [{ label: t("labels.decision"), value: decisionLabel(params, t) }],
};

/** A booking request is waiting for the room's managers. */
export const BookingRequested = defineTemplate("booking.requested");

/** The managers decided on the request. */
export const BookingDecided = defineTemplate("booking.decided", decisionSpec);

/** The hold of a pending request lapsed and the request was cancelled (D-60 AC4). */
export const BookingHoldExpired = defineTemplate("booking.holdExpired", {
  values: (params) => ({ room: textOf(params, "room") ?? "" }),
  facts: (params, t) => {
    const when = whenOf(params);
    return when ? [{ label: t("labels.when"), value: when }] : [];
  },
});

/** A service block clashes with a user booking; nothing was cancelled (D-61 AC3, SDD §23.4). */
export const BookingConflict = defineTemplate("booking.conflict", {
  values: (params) => ({
    room: textOf(params, "room") ?? "",
    service: textOf(params, "service") ?? "",
  }),
  facts: (params, t) => {
    const when = whenOf(params);
    return when ? [{ label: t("labels.when"), value: when }] : [];
  },
});

/**
 * The facility daily list (D-62 AC1). `list` has one line per booking, fields separated by a tab:
 * time range, unlock time, room, title, attendees, setup notes (`encodeDailyList` in
 * `@churchy/booking`). Each line becomes a labelled row: time and room, then title, unlock time,
 * attendees and the setup notes.
 */
export const BookingDailyList = defineTemplate("booking.dailyList", {
  values: (params) => ({
    date: textOf(params, "date") ?? "",
    count: String(numberOf(params, "count") ?? 0),
  }),
  facts: (params, t) => {
    const rows = (textOf(params, "list") ?? "").split("\n").flatMap((line) => {
      const [range = "", unlock = "", room = "", title = "", attendees = "", notes = ""] =
        line.split("\t");
      if (range === "") return [];
      const parts = [
        title,
        t("labels.unlock", { time: unlock }),
        attendees === "" ? "" : t("labels.attendees", { count: attendees }),
        notes === "" ? "" : `${t("labels.setupNotes")}: ${notes}`,
      ].filter((part) => part !== "");
      return [{ label: `${range} · ${room}`, value: parts.join(" · ") }];
    });
    const more = numberOf(params, "more") ?? 0;
    return more > 0
      ? [...rows, { label: t("labels.moreLabel"), value: t("labels.more", { count: more }) }]
      : rows;
  },
});
