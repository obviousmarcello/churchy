import { notFound } from "next/navigation";
import { formatDateLong } from "@churchy/hu";
import { AdminPage } from "@/components/admin";
import { DeleteButton } from "@/components/admin/content/delete-button";
import { EntityForm } from "@/components/admin/content/entity-form";
import { SavedNotice } from "@/components/admin/content/list-parts";
import { EditorLayout } from "@/components/admin/content/editor-layout";
import { PublishSection } from "@/components/admin/content/publish-section";
import { getT } from "@/i18n/server";
import { publishState } from "@/lib/admin/content";
import { announcementsHref } from "@/lib/announcements/view";
import { termRoutePath } from "@/lib/term-routes";
import {
  deleteAnnouncement,
  publishAnnouncement,
  unpublishAnnouncement,
  updateAnnouncement,
} from "@/server/content-actions";
import { adminData, canInChurch, mayOpen } from "@/server/content-admin";
import { announcementFields, announcementValues } from "@/server/content-fields";

type Params = Promise<{ id: string }>;

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("admin.content.announcements"), getT("common")]);
  return {
    title: `${t("editTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/** Edit a weekly announcement (D-21) with its publishing panel (D-20). */
export default async function Page({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [nav, t, form] = await Promise.all([
    getT("common.nav"),
    getT("admin.content.announcements"),
    getT("admin.content.form"),
  ]);
  const label = nav("sections.announcements");
  if (!(await mayOpen("announcements"))) {
    return <AdminPage title={label} section="announcements" />;
  }

  const { ctx, repos, now } = await adminData();
  const row = await repos.announcements.get(ctx, id);
  if (row === null) notFound();
  const state = publishState(row, now);
  const heading = t("editTitle");
  const mayPublish = await canInChurch("announcement.publish");
  // The goal of this page is the publication: while it is not live, the form's primary button
  // saves the edits and publishes in one step, and the panel's own "publish now" steps aside.
  const publishFromForm = mayPublish && (state === "draft" || state === "scheduled");

  return (
    <AdminPage
      title={heading}
      lead={t("heading", { date: formatDateLong(row.weekSunday) })}
      section="announcements"
      breadcrumbs={[{ label, href: "/munkater/weboldal/hirdetesek" }, { label: heading }]}
      testId="admin-announcement-edit"
    >
      <SavedNotice saved={query["mentve"] === "1"} />
      <EditorLayout
        aside={
          <>
            <PublishSection
              state={state}
              at={row.publishedAt}
              scheduling
              canPublish={mayPublish}
              publishInForm={publishFromForm}
              previewHref={`/munkater/weboldal/hirdetesek/${id}/elonezet`}
              liveHref={announcementsHref(termRoutePath(t, "announcementsSection"), {
                week: row.weekSunday,
              })}
              onPublish={publishAnnouncement.bind(null, id)}
              onUnpublish={unpublishAnnouncement.bind(null, id)}
            />
            <div>
              <DeleteButton
                name={formatDateLong(row.weekSunday)}
                onDelete={deleteAnnouncement.bind(null, id)}
                redirectTo="/munkater/weboldal/hirdetesek"
                size="md"
              />
            </div>
          </>
        }
      >
        <EntityForm
          action={updateAnnouncement.bind(null, id)}
          fields={await announcementFields()}
          values={announcementValues(row, row.weekSunday)}
          submitLabel={form("save")}
          intentButton={
            publishFromForm
              ? { value: "publish", label: t("publish"), primary: true, help: t("publishHelp") }
              : undefined
          }
          cancelHref="/munkater/weboldal/hirdetesek"
          testId="announcement-form"
        />
      </EditorLayout>
    </AdminPage>
  );
}
