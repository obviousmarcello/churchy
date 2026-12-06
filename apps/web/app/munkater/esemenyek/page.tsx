import Link from "next/link";
import type { Metadata } from "next";
import { Badge, ButtonLink, FormattedDate, FormattedTime, type BadgeTone } from "@churchy/ui";
import type { EventVisibility } from "@churchy/contracts";
import { AdminPage, DataTable } from "@/components/admin";
import { DeleteButton } from "@/components/admin/content/delete-button";
import { ListFilters, StateBadge } from "@/components/admin/content/list-parts";
import { getT } from "@/i18n/server";
import { deleteEvent } from "@/server/content-actions";
import { adminData, matches, parseFilters } from "@/server/content-admin";
import { loadEventRights } from "@/server/event-editor";
import { listEvents } from "@/server/music/models/events";

export async function generateMetadata(): Promise<Metadata> {
  const [nav, common] = await Promise.all([getT("common.nav"), getT("common")]);
  return {
    title: `${nav("sections.events")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const WINDOW = { from: "2000-01-01T00:00:00Z", to: "2100-01-01T00:00:00Z" };

type Layer = "" | "public" | "internal";

/** One row of the merged list: a website event or an internal (music-calendar) one. */
interface Row {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  visibility: EventVisibility;
  /** The website state of a public event; internal events have none. */
  state: "draft" | "published" | "cancelled" | null;
  kind: "site" | "music";
  series: boolean;
  category: string | null;
}

const TONE: Record<EventVisibility, BadgeTone> = {
  public: "success",
  staff: "neutral",
  team: "neutral",
  private: "neutral",
};

function layerOf(params: Record<string, string | string[] | undefined>): Layer {
  const value = params["lathatosag"];
  return value === "public" || value === "internal" ? value : "";
}

/**
 * Események: the church's public (website) and internal events in one list (owner decision
 * 2026-12-06). Public events are the website's `repos.events` rows, internal ones the music
 * calendar's; what the actor sees follows `can()` (website `event.create`, music events view).
 */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const [nav, t, list, visibilityT, music, params] = await Promise.all([
    getT("common.nav"),
    getT("admin.content.events"),
    getT("admin.content.list"),
    getT("admin.content.events.visibility"),
    getT("music.events"),
    searchParams,
  ]);
  const title = nav("sections.events");
  const { q, state } = parseFilters(params);
  const layer = layerOf(params);

  const [rights, { ctx, repos, now }] = await Promise.all([loadEventRights(), adminData()]);

  const rows: Row[] = [];
  const musicIds = new Set<string>();
  if (rights.musicUser !== null) {
    for (const e of await listEvents()) {
      musicIds.add(e.id);
      if (e.parentEventId !== null) continue;
      rows.push({
        id: e.id,
        title: e.title,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        allDay: false,
        visibility: e.isPrivate ? "private" : "staff",
        state: null,
        kind: "music",
        series: e.rrule !== null,
        category: null,
      });
    }
  }
  // Website-calendar events: a person who may edit the website sees all of them (as the old
  // website events list), anyone else only what is public anyway.
  // (Not while the website events module is off, D-25: the events stay, they are just not listed.)
  for (const e of rights.siteModuleOn ? await repos.events.list(ctx, WINDOW) : []) {
    if (e.parentEventId !== null || musicIds.has(e.id)) continue;
    if (!rights.canCreateSite && !(e.visibility === "public" && e.status === "published")) continue;
    rows.push({
      id: e.id,
      title: e.title,
      startsAt: e.startsAt,
      endsAt: e.endsAt ?? e.startsAt,
      allDay: e.allDay,
      visibility: e.visibility,
      state: e.visibility === "public" ? e.status : null,
      kind: "site",
      series: e.rrule !== null,
      category: e.category,
    });
  }

  const visible = rows
    .filter((r) => matches(q, r.title, r.category))
    .filter((r) => layer === "" || (layer === "public") === (r.visibility === "public"))
    .filter((r) => state === "" || r.state === state);

  // Coming up first (earliest first), then what is over (latest first).
  const nowMs = now.getTime();
  const ended = (r: Row) => Date.parse(r.endsAt) <= nowMs;
  const upcoming = visible
    .filter((r) => !ended(r))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const past = visible
    .filter(ended)
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
  const ordered = [...upcoming, ...past];

  const canAdd = rights.canCreateSite || rights.canManageMusic;
  const editHref = (r: Row) =>
    r.kind === "music" ? `/munkater/esemenyek/${r.id}` : `/munkater/esemenyek/${r.id}/szerkesztes`;

  return (
    <AdminPage
      title={title}
      lead={t("lead")}
      testId="events-section"
      actions={
        canAdd ? <ButtonLink href="/munkater/esemenyek/uj">{t("newButton")}</ButtonLink> : null
      }
    >
      <nav aria-label={title} className="flex flex-wrap gap-2">
        <ButtonLink href="/munkater/esemenyek/naptar" variant="outline" size="sm">
          {music("calendar.title")}
        </ButtonLink>
        {rights.musicUser !== null &&
        (rights.musicUser.canEditEvents || rights.musicUser.leadsGroups) ? (
          <ButtonLink href="/munkater/esemenyek/csoportok" variant="outline" size="sm">
            {music("groupsLink")}
          </ButtonLink>
        ) : null}
        {rights.musicUser?.canManageAnnouncements ? (
          <ButtonLink href="/munkater/esemenyek/hirdetesek" variant="outline" size="sm">
            {music("media.sourcesLink")}
          </ButtonLink>
        ) : null}
      </nav>
      <ListFilters
        q={q}
        state={state}
        states={["draft", "published", "cancelled"]}
        action="/munkater/esemenyek"
        extra={{
          name: "lathatosag",
          label: t("filters.visibility"),
          value: layer,
          options: [
            { value: "", label: t("filters.all") },
            { value: "public", label: t("filters.public") },
            { value: "internal", label: t("filters.internal") },
          ],
        }}
      />
      <DataTable<Row>
        caption={t("caption")}
        captionHidden
        testId="events-table"
        rows={ordered}
        rowKey={(r) => r.id}
        empty={rows.length === 0 ? t("empty") : t("emptyFiltered")}
        columns={[
          {
            key: "title",
            header: t("columns.title"),
            rowHeader: true,
            cell: (r) => (
              <span className="flex flex-wrap items-center gap-2">
                <Link href={editHref(r)} className="font-semibold text-primary">
                  {r.title}
                </Link>
                {r.series ? <Badge tone="info">{t("badges.series")}</Badge> : null}
              </span>
            ),
          },
          {
            key: "when",
            header: t("columns.when"),
            cell: (r) => (
              <span>
                <FormattedDate value={r.startsAt} format="short" />
                {r.allDay ? null : (
                  <>
                    {", "}
                    <FormattedTime value={r.startsAt} />
                  </>
                )}
              </span>
            ),
          },
          {
            key: "visibility",
            header: t("columns.visibility"),
            cell: (r) => (
              <Badge tone={TONE[r.visibility]} data-visibility={r.visibility}>
                {visibilityT(r.visibility)}
              </Badge>
            ),
          },
          {
            key: "state",
            header: t("columns.state"),
            cell: (r) =>
              r.state === null ? <span aria-hidden="true">–</span> : <StateBadge state={r.state} />,
          },
          {
            key: "actions",
            header: list("actions"),
            align: "end",
            cell: (r) => (
              <span className="inline-flex items-center gap-1">
                <ButtonLink
                  href={editHref(r)}
                  variant="outline"
                  size="sm"
                  aria-label={list("editItem", { name: r.title })}
                >
                  {list("edit")}
                </ButtonLink>
                {r.kind === "site" && rights.canDeleteSite ? (
                  <DeleteButton name={r.title} onDelete={deleteEvent.bind(null, r.id)} />
                ) : null}
              </span>
            ),
          },
        ]}
      />
    </AdminPage>
  );
}
