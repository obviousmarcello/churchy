import { notFound } from "next/navigation";
import type { EventInvitation } from "@churchy/contracts";
import { budapestDate, describeRecurrence, richTextPlain } from "@churchy/events";
import { formatPersonName } from "@churchy/hu";
import { Badge, ButtonLink, FormattedDate, FormattedTime } from "@churchy/ui";
import { DeleteButton } from "@/components/admin/content/delete-button";
import { EntityForm } from "@/components/admin/content/entity-form";
import { SavedNotice } from "@/components/admin/content/list-parts";
import { getT } from "@/i18n/server";
import { countResponses, REMINDER_PRESETS } from "@/lib/events/invitations";
import { eventVisibleTo, mayEditEvent } from "@/lib/workspace/event-access";
import { deleteWorkspaceEvent, updateWorkspaceEvent } from "@/server/workspace-event-actions";
import { eventFormFields, eventFormValues } from "@/server/workspace-event-form";
import { getMemberEnv } from "@/server/workspace";
import { requireWorkspaceModule } from "@/server/workspace-nav";
import { InvitationsPanel, type InviteeRow } from "./invitations-panel";
import { RsvpCard } from "./rsvp-card";

type Params = Promise<{ id: string }>;

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.event"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

/** An event of the workspace calendar (D-57): details for everyone who may see it, a form for editors. */
export default async function EventPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireWorkspaceModule("ws.calendar");
  const [{ id }, query, env, t, vis, form] = await Promise.all([
    params,
    searchParams,
    getMemberEnv(),
    getT("munkater.event"),
    getT("munkater.entry.visibility"),
    getT("admin.content.form"),
  ]);
  const { repos, ctx, actor } = env;
  const [event, calendars] = await Promise.all([
    repos.events.get(ctx, id),
    repos.events.listCalendars(ctx),
  ]);
  const calendar = event ? calendars.find((c) => c.id === event.calendarId) : undefined;
  // An invitation lets the invited person see the event (D-59); anything else hidden looks exactly
  // like a missing event.
  const invitations =
    event === null ? [] : await repos.events.listInvitations(ctx, { eventId: event.id });
  const myPersonId = env.me?.personId ?? null;
  const mine = invitations.find((i) => i.personId === myPersonId);
  if (event === null || !(eventVisibleTo(actor, event, calendar) || mine !== undefined)) notFound();

  const location =
    event.locationId === null ? null : await repos.locations.get(ctx, event.locationId);
  const team = event.teamId === null ? null : await repos.teams.get(ctx, event.teamId);
  const recurrence =
    event.rrule === null
      ? null
      : describeRecurrence(event.rrule, { start: event.startsAt, allDay: event.allDay });
  const body = event.body === null ? "" : richTextPlain(event.body);
  const editable = mayEditEvent(actor, event, calendar);
  const guestList = editable ? await loadGuestList(env, event.id, invitations) : null;

  return (
    <div className="flex max-w-2xl flex-col gap-5" data-testid="workspace-event">
      <header className="flex flex-col gap-2">
        <ButtonLink href="/munkater/naptar" variant="outline" size="sm" className="self-start">
          {t("back")}
        </ButtonLink>
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
          {event.title}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{vis(event.visibility)}</Badge>
          {calendar ? <Badge tone="info">{calendar.name}</Badge> : null}
          {team ? <Badge>{team.name}</Badge> : null}
        </div>
      </header>
      <SavedNotice saved={query["mentve"] === "1"} />
      {mine ? <RsvpCard eventId={event.id} response={mine.response} /> : null}
      <dl className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <dt className="font-semibold">{t("when")}</dt>
        <dd>
          <FormattedDate value={budapestDate(event.startsAt)} />
          {event.allDay ? null : (
            <>
              {", "}
              <FormattedTime value={event.startsAt} end={event.endsAt ?? undefined} />
            </>
          )}
          {recurrence ? <p className="text-muted">{recurrence}</p> : null}
        </dd>
        {location ? (
          <>
            <dt className="font-semibold">{t("where")}</dt>
            <dd>{location.name}</dd>
          </>
        ) : null}
        {body === "" ? null : (
          <>
            <dt className="font-semibold">{t("about")}</dt>
            <dd className="whitespace-pre-line">{body}</dd>
          </>
        )}
      </dl>
      {guestList ? <InvitationsPanel eventId={event.id} {...guestList} /> : null}
      {editable ? (
        <section
          aria-labelledby="edit-heading"
          className="flex flex-col gap-4 border-t border-border pt-5"
        >
          <h2 id="edit-heading" className="font-heading text-fs-5 font-bold">
            {t("editTitle")}
          </h2>
          <EntityForm
            action={updateWorkspaceEvent.bind(null, id)}
            fields={await eventFormFields(env, event)}
            values={await eventFormValues(env, event, null)}
            submitLabel={form("save")}
            cancelHref="/munkater/naptar"
            testId="event-form"
          />
          <div>
            <DeleteButton
              name={event.title}
              onDelete={deleteWorkspaceEvent.bind(null, id)}
              redirectTo="/munkater/naptar"
              size="md"
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}

/**
 * What the organiser sees: the guests with their answers and the counts. Built on the server so
 * other people's answers never reach a viewer who may not edit the event.
 */
async function loadGuestList(
  env: Awaited<ReturnType<typeof getMemberEnv>>,
  eventId: string,
  invitations: readonly EventInvitation[],
) {
  const { repos, ctx } = env;
  const [people, teams, reminders] = await Promise.all([
    repos.people.list(ctx, { active: true }),
    repos.teams.list(ctx),
    repos.events.listReminders(ctx, eventId),
  ]);
  const nameOf = new Map(
    people.map((p) => [
      p.id,
      formatPersonName({ familyName: p.familyName, givenName: p.givenName }),
    ]),
  );
  const teamName = new Map(teams.map((tm) => [tm.id, tm.name]));
  const invitees: InviteeRow[] = invitations.map((i) => ({
    personId: i.personId,
    name: nameOf.get(i.personId) ?? i.personId,
    teamName: i.teamId === null ? null : (teamName.get(i.teamId) ?? null),
    response: i.response,
  }));
  return {
    invitees,
    counts: countResponses(invitations),
    people: people.map((p) => ({ id: p.id, name: nameOf.get(p.id) ?? p.id })),
    teams: teams.map((tm) => ({ id: tm.id, name: tm.name })),
    reminders,
    presets: REMINDER_PRESETS,
  };
}
