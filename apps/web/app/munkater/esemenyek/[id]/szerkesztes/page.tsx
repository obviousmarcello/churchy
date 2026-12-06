import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert, ButtonLink } from "@churchy/ui";
import { AdminPage } from "@/components/admin";
import { DeleteButton } from "@/components/admin/content/delete-button";
import { EditorLayout } from "@/components/admin/content/editor-layout";
import { SavedNotice } from "@/components/admin/content/list-parts";
import { PublishSection } from "@/components/admin/content/publish-section";
import { getT } from "@/i18n/server";
import { visibilityChoices } from "@/lib/events/editor-rights";
import { deleteEvent, setEventStatus, updateEvent } from "@/server/content-actions";
import { adminData, canInChurch } from "@/server/content-admin";
import { eventValues } from "@/server/content-fields";
import { loadEventRights } from "@/server/event-editor";
import { requireModule } from "@/server/modules";
import { getEvent } from "@/server/music/models/events";
import { deleteEventAction, updateEventAction } from "../../actions";
import { EventEditorForm } from "../../event-editor-form";
import { DeleteEvent } from "./delete-event";

type Params = Promise<{ id: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const [t, common] = await Promise.all([getT("admin.content.events"), getT("common")]);
  return {
    title: `${t("editTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/** Budapest wall-clock time as a `datetime-local` value. */
function localValue(iso: string): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Budapest",
    dateStyle: "short",
    timeStyle: "short",
  })
    .format(new Date(iso))
    .replace(" ", "T");
}

/**
 * Edit an event, whichever it is (owner decision 2026-12-06). An internal event of the music
 * calendar keeps its music fields (length, stream, areas); a website event keeps the website
 * fields and the publishing panel. The visibility control offers what `can()` allows: *Nyilvános*
 * only with the website permission, never for a music-calendar event.
 */
export default async function Page({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<{ alkalom?: string; mentve?: string }>;
}) {
  const [{ id }, query, t, visibilityT, form, music] = await Promise.all([
    params,
    searchParams,
    getT("admin.content.events"),
    getT("admin.content.events.visibility"),
    getT("admin.content.form"),
    getT("music.events"),
  ]);
  const rights = await loadEventRights();

  // An internal event of the music calendar (the music model sees only those).
  const internal = rights.musicUser === null ? null : await getEvent(id);
  if (internal !== null && rights.musicUser !== null) {
    if (!(await rights.musicUser.canManageIn("event", internal.areaIds))) notFound();
    // `?alkalom=<original start>` edits one occurrence of a series (a child event).
    const occurrence = internal.rrule !== null && query.alkalom ? query.alkalom : null;
    const visibility = internal.isPrivate ? "private" : "staff";
    return (
      <AdminPage
        title={music("edit.title")}
        testId="event-edit"
        actions={
          <ButtonLink href={`/munkater/esemenyek/${internal.id}`} variant="outline">
            {t("backToEvent", { title: internal.title })}
          </ButtonLink>
        }
      >
        <EventEditorForm
          kind="music"
          rights={{ canPublic: false, internal: "music" }}
          choices={visibilityChoices("music", visibility, {
            canPublic: false,
            internal: "music",
          }).map((value) => ({ value, label: visibilityT(value) }))}
          visibility={visibility}
          values={{
            title: internal.title,
            startsAt: localValue(occurrence ?? internal.startsAt),
            endsAt: "",
            durationMinutes: String(internal.durationMinutes),
            youtubeUrl: internal.youtubeUrl ?? "",
            slug: "",
            calendarId: "",
            locationId: "",
            category: "",
            body: "",
          }}
          calendars={[]}
          locations={[]}
          showRecurrence={false}
          siteAction={updateEvent.bind(null, internal.id)}
          musicAction={updateEventAction}
          hidden={{ id: internal.id, ...(occurrence ? { recurrenceId: occurrence } : {}) }}
          submitLabel={form("save")}
          cancelHref={`/munkater/esemenyek/${internal.id}`}
          visibilityHelp={t("form.internalVisibilityHelp")}
          testId="event-form"
        />
        <DeleteEvent id={internal.id} action={deleteEventAction} series={internal.rrule !== null} />
      </AdminPage>
    );
  }

  // A website event (public, or internal in a website calendar): part of the events module.
  await requireModule("events");
  if (!(await canInChurch("event.edit"))) notFound();
  const { ctx, repos } = await adminData();
  const event = await repos.events.get(ctx, id);
  if (event === null) notFound();
  const [calendars, locations, values, canPublish] = await Promise.all([
    repos.events.listCalendars(ctx),
    repos.locations.list(ctx),
    eventValues(ctx, repos, event),
    canInChurch("event.publish"),
  ]);
  const editor = { canPublic: true, internal: "site" as const };

  return (
    <AdminPage title={event.title} testId="admin-event-edit">
      <SavedNotice saved={query.mentve === "1"} />
      <EditorLayout
        aside={
          <>
            {event.visibility === "public" ? (
              <PublishSection
                state={event.status}
                scheduling={false}
                canPublish={canPublish}
                previewHref={`/munkater/esemenyek/${id}/elonezet`}
                liveHref={`/esemenyek/${event.slug}`}
                onPublish={setEventStatus.bind(null, id, "published")}
                onUnpublish={setEventStatus.bind(null, id, "draft")}
                onCancel={setEventStatus.bind(null, id, "cancelled")}
              />
            ) : (
              <Alert tone="info" title={t("form.notPublicTitle")}>
                <p>{t("form.notPublicBody")}</p>
              </Alert>
            )}
            <div>
              <DeleteButton
                name={event.title}
                onDelete={deleteEvent.bind(null, id)}
                redirectTo="/munkater/esemenyek"
                size="md"
              />
            </div>
          </>
        }
      >
        {event.rrule !== null ? (
          <div className="max-w-2xl">
            <Alert tone="info" title={t("columns.when")}>
              <p>{t("recurring")}</p>
            </Alert>
          </div>
        ) : null}
        <EventEditorForm
          kind="site"
          rights={editor}
          choices={visibilityChoices("site", event.visibility, editor).map((value) => ({
            value,
            label: visibilityT(value),
          }))}
          visibility={event.visibility}
          values={{
            title: values["title"] ?? "",
            startsAt: values["startsAt"] ?? "",
            endsAt: values["endsAt"] ?? "",
            durationMinutes: "90",
            youtubeUrl: "",
            slug: values["slug"] ?? "",
            calendarId: values["calendarId"] ?? "",
            locationId: values["locationId"] ?? "",
            category: values["category"] ?? "",
            body: values["body"] ?? "",
          }}
          calendars={calendars.map((c) => ({ value: c.id, label: c.name }))}
          locations={locations.map((l) => ({ value: l.id, label: l.name }))}
          showRecurrence={false}
          siteAction={updateEvent.bind(null, id)}
          musicAction={updateEventAction}
          submitLabel={form("save")}
          cancelHref="/munkater/esemenyek"
          testId="event-form"
        />
      </EditorLayout>
    </AdminPage>
  );
}
