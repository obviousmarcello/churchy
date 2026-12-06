import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin";
import { getT } from "@/i18n/server";
import { visibilityChoices } from "@/lib/events/editor-rights";
import { createEvent } from "@/server/content-actions";
import { adminData } from "@/server/content-admin";
import { loadEventRights, newEventRights } from "@/server/event-editor";
import { listServiceAreas } from "@/server/music/models/groups";
import { createEventAction } from "../actions";
import { EventEditorForm } from "../event-editor-form";

export async function generateMetadata(): Promise<Metadata> {
  const [flow, common] = await Promise.all([getT("admin.flows"), getT("common")]);
  return {
    title: `${flow("eventNew")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * New event: one form with a visibility control (owner decision 2026-12-06). *Nyilvános* is only
 * offered where the website permission (`event.create`) allows it; the server actions check again.
 */
export default async function Page() {
  const [flow, form, visibilityT, music] = await Promise.all([
    getT("admin.flows"),
    getT("admin.content.form"),
    getT("admin.content.events.visibility"),
    getT("music.events"),
  ]);
  const rights = await loadEventRights();
  const editor = newEventRights(rights);
  const choices = visibilityChoices("new", null, editor);
  if (choices.length === 0) notFound();

  const { ctx, repos } = await adminData();
  const [calendars, locations] = await Promise.all([
    repos.events.listCalendars(ctx),
    repos.locations.list(ctx),
  ]);
  // New events go into the church's own calendar first (as the old website form did).
  const calendar = calendars.find((c) => c.kind === "shared") ?? calendars[0];
  // Area-role users create internal events in their areas only.
  const user = rights.musicUser;
  const areaIds = user !== null && !user.canEditEvents ? await user.eventAreaIds() : [];
  const areaOptions =
    user !== null && !user.canEditEvents && areaIds.length > 0
      ? (await listServiceAreas({ withRoot: true })).filter((area) => areaIds.includes(area.id))
      : undefined;

  return (
    <AdminPage title={flow("eventNew")} testId="event-new">
      <EventEditorForm
        kind="new"
        rights={editor}
        choices={choices.map((value) => ({ value, label: visibilityT(value) }))}
        visibility={choices[0]!}
        values={{
          title: "",
          startsAt: "",
          endsAt: "",
          durationMinutes: "90",
          youtubeUrl: "",
          slug: "",
          calendarId: calendar?.id ?? "",
          locationId: "",
          category: "",
          body: "",
        }}
        calendars={calendars.map((c) => ({ value: c.id, label: c.name }))}
        locations={locations.map((l) => ({ value: l.id, label: l.name }))}
        {...(areaOptions ? { areaOptions } : {})}
        showRecurrence
        siteAction={createEvent}
        musicAction={createEventAction}
        submitLabel={form("createEvent")}
        cancelHref="/munkater/esemenyek"
        testId="event-form"
      />
      {user?.canEditEvents ? (
        <p className="max-w-2xl text-fs-2">
          <Link href="/munkater/esemenyek/uj/sorozat" className="underline">
            {music("series.link")}
          </Link>
        </p>
      ) : null}
    </AdminPage>
  );
}
