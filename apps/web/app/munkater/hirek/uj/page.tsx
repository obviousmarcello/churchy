import { notFound } from "next/navigation";
import { EntityForm } from "@/components/admin/content/entity-form";
import { getT } from "@/i18n/server";
import { loadBoard } from "@/server/board";
import { createBoardPost } from "@/server/board-actions";
import { boardFields, boardValues } from "@/server/board-fields";
import { getMemberEnv } from "@/server/workspace";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.board"), getT("common")]);
  return {
    title: `${t("new")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/** New post (D-80): saved as a draft, or published at once (push to the addressed people). */
export default async function NewBoardPostPage() {
  const [env, t, form] = await Promise.all([
    getMemberEnv(),
    getT("munkater.board"),
    getT("admin.content.form"),
  ]);
  const [board, teams] = await Promise.all([loadBoard(env), env.repos.teams.list(env.ctx)]);
  if (!board.canWrite) notFound();
  return (
    <div className="flex flex-col gap-6" data-testid="board-new-page">
      <header>
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">{t("new")}</h1>
        <p className="mt-1 text-fs-4 text-muted">{t("newLead")}</p>
      </header>
      <EntityForm
        action={createBoardPost}
        fields={await boardFields(teams)}
        values={boardValues()}
        submitLabel={form("create")}
        intentButton={{ value: "publish", label: t("manage.publishNow"), primary: true }}
        cancelHref="/munkater/hirek"
        testId="board-form"
      />
    </div>
  );
}
