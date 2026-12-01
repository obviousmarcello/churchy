import type { Metadata } from "next";
import { Suspense } from "react";

import { getI18n } from "@/i18n/music/server";
import { firstParam } from "@/lib/music/song-filters";
import { requirePageUser } from "@/server/music/auth";
import {
  getEventProjection,
  getEventProjectionConnection,
} from "@/server/music/models/projections";
import { getEventLiveSession } from "@/server/music/models/live-sessions";
import { canProjectEvent } from "@/server/music/models/realtime-access";
import { isWorkspaceModuleOn, requireWorkspaceModule } from "@/server/workspace-nav";
import type { ProjectionPageProps } from "./page-props";
import { EventProjectionController } from "./event-controller";
import { ProjectionGate, ProjectionLoading } from "./gate";
import { RehearsalProjectionController } from "./rehearsal-controller";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.project.page.metadataTitle };
}

// The controller of a projection, a full-screen page (see `isFullScreenPath`).
// Open it with one of (see `projectionHref`):
// - `?event=<id>`: the items of the event. For its volunteers, the music
//   leaders and the superadmins. Screens on other devices work too.
// // The screen is `/munkater/vetites/kepernyo` with the same query.
export default function ProjectPage({ searchParams }: ProjectionPageProps) {
  return (
    // Stage scheme (spec §3.1): the projection controller is run in a dim church.
    <div data-ui="admin" data-scheme="dark" className="min-h-full bg-surface text-text">
      <Suspense fallback={<ProjectionLoading />}>
        <Controller searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Controller({ searchParams }: ProjectionPageProps) {
  const [params, user] = await Promise.all([searchParams, requirePageUser()]);
  // The ids in the database and in the Realtime topics are lower case (see `projection_access()`).
  const eventId = firstParam(params.event)?.toLowerCase();

  if (eventId) {
    if (!(await canProjectEvent(eventId))) return <ProjectionGate reason="forbidden" />;
    const [projection, connection, live] = await Promise.all([
      getEventProjection(eventId),
      getEventProjectionConnection(eventId),
      // The controller follows the leader of the live session, while the module "sheet.live" is on.
      isWorkspaceModuleOn("ws.music.sheet.live").then((on) =>
        on ? getEventLiveSession(eventId) : null,
      ),
    ]);
    if (!projection || !connection) return <ProjectionGate reason="notFound" />;
    return (
      <EventProjectionController
        projection={projection}
        connection={connection}
        liveTopic={live?.topic ?? null}
        canEditItems={user.canEditEvents}
      />
    );
  }

  if (params.rehearsal !== undefined) {
    // The projection of a rehearsal is a part of the module "rehearsal".
    await requireWorkspaceModule("ws.music.rehearsal");
    return <RehearsalProjectionController />;
  }
  return <ProjectionGate reason="noSource" />;
}
