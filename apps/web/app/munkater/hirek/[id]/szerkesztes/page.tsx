import { notFound } from "next/navigation";
import { EntityForm } from "@/components/admin/content/entity-form";
import { getT } from "@/i18n/server";
import { loadBoardPost } from "@/server/board";
import { updateBoardPost } from "@/server/board-actions";
import { boardFields, boardValues } from "@/server/board-fields";
import { getMemberEnv } from "@/server/workspace";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.board"), getT("common")]);
  return {
    title: `${t("manage.edit")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/** Edit a draft or a published post (D-80); an archived post is read-only. */
export default async function EditBoardPostPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, env, t, form] = await Promise.all([
    params,
    getMemberEnv(),
    getT("munkater.board"),
    getT("admin.content.form"),
  ]);
  const detail = await loadBoardPost(env, id);
  if (detail === null || !detail.manage || detail.post.status === "archived") notFound();
  return (
    <div className="flex flex-col gap-6" data-testid="board-edit-page">
      <header>
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
          {t("manage.edit")}
        </h1>
        <p className="mt-1 text-fs-4 text-muted">{detail.post.title}</p>
      </header>
      <EntityForm
        action={updateBoardPost.bind(null, id)}
        fields={await boardFields(detail.teams)}
        values={boardValues(detail.post)}
        submitLabel={form("save")}
        intentButton={
          detail.post.status === "draft"
            ? { value: "publish", label: t("manage.publishNow"), primary: true }
            : undefined
        }
        cancelHref={`/munkater/hirek/${id}`}
        testId="board-form"
      />
    </div>
  );
}
