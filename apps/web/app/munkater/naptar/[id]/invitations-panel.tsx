"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Badge, Button, Checkbox, Fieldset } from "@churchy/ui";
import type { BadgeTone } from "@churchy/ui";
import type { InvitationResponse } from "@churchy/contracts";
import { useT } from "@/i18n/client";
import { RESPONSES, type ResponseCounts } from "@/lib/events/invitations";
import {
  inviteToEvent,
  removeInvitation,
  saveEventReminders,
} from "@/server/event-invitation-actions";

export interface InviteeRow {
  personId: string;
  /** Display name, family name first. */
  name: string;
  teamName: string | null;
  response: InvitationResponse;
}

export interface InvitationsPanelProps {
  eventId: string;
  invitees: readonly InviteeRow[];
  counts: ResponseCounts;
  people: readonly { id: string; name: string }[];
  teams: readonly { id: string; name: string }[];
  /** Reminder offsets in minutes the event has now. */
  reminders: readonly number[];
  presets: readonly number[];
}

const TONES: Record<InvitationResponse, BadgeTone> = {
  yes: "success",
  maybe: "warning",
  no: "danger",
  pending: "neutral",
};

type PresetKey = "15" | "60" | "180" | "1440" | "2880" | "10080";

type Notice = "sent" | "nothingNew" | "removed" | "reminders" | "invalid" | "failed" | null;

/**
 * The organiser's side of an event (D-59 AC1): response counts, the guest list, inviting people
 * and whole teams, and the reminder offsets. Shown only to who may edit the event; the server
 * checks the same right on every action.
 */
export function InvitationsPanel(props: InvitationsPanelProps) {
  const { eventId, invitees, counts, people, teams, reminders, presets } = props;
  const t = useT("munkater.eventInvites.panel");
  const responses = useT("munkater.eventInvites.panel.responses");
  const offsetLabel = useT("munkater.eventInvites.panel.reminders.offsets");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<Notice>(null);
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [offsets, setOffsets] = useState<number[]>([...reminders]);

  const toggle = (list: string[], set: (next: string[]) => void, id: string) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const run = (action: () => Promise<{ ok: boolean; value?: string }>, done: Notice) =>
    start(async () => {
      setNotice(null);
      const result = await action();
      if (!result.ok) return setNotice("failed");
      const value = result.value;
      if (value === "ok") {
        setNotice(done);
        router.refresh();
      } else if (value === "nothingNew") setNotice("nothingNew");
      else setNotice(value === "invalid" ? "invalid" : "failed");
    });

  const invite = () =>
    run(async () => {
      const result = await inviteToEvent(eventId, personIds, teamIds);
      if (result.ok && result.value === "ok") {
        setPersonIds([]);
        setTeamIds([]);
      }
      return result;
    }, "sent");

  // Anyone is already invited who is in the list: do not offer them again.
  const invited = new Set(invitees.map((i) => i.personId));
  const offerable = people.filter((p) => !invited.has(p.id));
  const allOffsets = [...new Set([...presets, ...reminders])].sort((a, b) => a - b);

  return (
    <section
      aria-labelledby="invitees-heading"
      className="flex flex-col gap-5 border-t border-border pt-5"
      data-testid="event-invitations"
    >
      <div>
        <h2 id="invitees-heading" className="m-0 font-heading text-fs-5 font-bold">
          {t("title")}
        </h2>
        <p className="mt-1 mb-0 text-muted">{t("lead")}</p>
      </div>

      <ul
        aria-label={t("countsLabel")}
        className="m-0 flex list-none flex-wrap gap-2 p-0"
        data-testid="invitation-counts"
      >
        {RESPONSES.map((r) => (
          <li key={r}>
            <Badge tone={TONES[r]}>
              {t(`counts.${r}`)}: {counts[r]}
            </Badge>
          </li>
        ))}
        <li>
          <Badge>
            {t("counts.total")}: {counts.total}
          </Badge>
        </li>
      </ul>

      {notice === null ? null : (
        <Alert
          tone={notice === "invalid" || notice === "failed" ? "danger" : "success"}
          role={notice === "invalid" || notice === "failed" ? "alert" : "status"}
        >
          {notice === "sent"
            ? t("sent")
            : notice === "nothingNew"
              ? t("nothingNew")
              : notice === "removed"
                ? t("removed")
                : notice === "reminders"
                  ? t("reminders.saved")
                  : t("invalid")}
        </Alert>
      )}

      {invitees.length === 0 ? (
        <p className="m-0 text-muted">{t("empty")}</p>
      ) : (
        <table className="w-full border-collapse text-left text-fs-3" aria-label={t("listLabel")}>
          <thead>
            <tr>
              <th scope="col" className="py-2 pr-3">
                {t("columnPerson")}
              </th>
              <th scope="col" className="py-2 pr-3">
                {t("columnVia")}
              </th>
              <th scope="col" className="py-2 pr-3">
                {t("columnResponse")}
              </th>
              <th scope="col" className="py-2">
                <span className="sr-only">{t("remove")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {invitees.map((row) => (
              <tr key={row.personId} className="border-t border-border">
                <th scope="row" className="py-2 pr-3 font-normal">
                  {row.name}
                </th>
                <td className="py-2 pr-3">
                  {row.teamName === null ? t("viaPerson") : `${t("viaTeam")}: ${row.teamName}`}
                </td>
                <td className="py-2 pr-3">
                  <Badge tone={TONES[row.response]}>{responses(row.response)}</Badge>
                </td>
                <td className="py-2 text-right">
                  <Button
                    variant="ghostDanger"
                    size="sm"
                    disabled={pending}
                    aria-label={`${t("removeLabel")}: ${row.name}`}
                    onClick={() => run(() => removeInvitation(eventId, row.personId), "removed")}
                  >
                    {t("remove")}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          invite();
        }}
      >
        <h3 className="m-0 text-fs-4 font-bold">{t("inviteHeading")}</h3>
        {teams.length > 0 ? (
          <Fieldset legend={t("teamsLabel")} description={t("teamsHelp")}>
            <div className="flex flex-wrap gap-x-6">
              {teams.map((team) => (
                <Checkbox
                  key={team.id}
                  name="teamIds"
                  label={team.name}
                  checked={teamIds.includes(team.id)}
                  onChange={() => toggle(teamIds, setTeamIds, team.id)}
                />
              ))}
            </div>
          </Fieldset>
        ) : null}
        {offerable.length > 0 ? (
          <Fieldset legend={t("peopleLabel")} description={t("peopleHelp")}>
            <div className="grid max-h-72 gap-x-6 overflow-y-auto sm:grid-cols-2">
              {offerable.map((person) => (
                <Checkbox
                  key={person.id}
                  name="personIds"
                  label={person.name}
                  checked={personIds.includes(person.id)}
                  onChange={() => toggle(personIds, setPersonIds, person.id)}
                />
              ))}
            </div>
          </Fieldset>
        ) : null}
        <Button
          type="submit"
          className="self-start"
          disabled={pending || personIds.length + teamIds.length === 0}
          data-testid="invite-send"
        >
          {t("send")}
        </Button>
      </form>

      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => saveEventReminders(eventId, offsets), "reminders");
        }}
      >
        <Fieldset legend={t("reminders.heading")} description={t("reminders.lead")}>
          <div className="flex flex-wrap gap-x-6">
            {allOffsets.map((minutes) => (
              <Checkbox
                key={minutes}
                name="offsets"
                label={
                  presets.includes(minutes)
                    ? offsetLabel(String(minutes) as PresetKey)
                    : `${minutes} ${t("reminders.minutesSuffix")}`
                }
                checked={offsets.includes(minutes)}
                onChange={() =>
                  setOffsets(
                    offsets.includes(minutes)
                      ? offsets.filter((m) => m !== minutes)
                      : [...offsets, minutes],
                  )
                }
              />
            ))}
          </div>
        </Fieldset>
        <Button type="submit" variant="outline" className="self-start" disabled={pending}>
          {t("reminders.save")}
        </Button>
      </form>
    </section>
  );
}
