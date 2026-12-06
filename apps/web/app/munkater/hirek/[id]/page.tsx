import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, ButtonLink, FormattedDate, FormattedDateTime, RichTextContent } from "@churchy/ui";
import { DeleteButton } from "@/components/admin/content/delete-button";
import { SavedNotice } from "@/components/admin/content/list-parts";
import { PostActions, ReadReceipt } from "@/components/board/post-actions";
import { getT } from "@/i18n/server";
import { audienceLabels } from "@/lib/board/audience";
import { loadBoardPost } from "@/server/board";
import {
  archiveBoardPost,
  deleteBoardPost,
  markBoardRead,
  publishBoardPost,
} from "@/server/board-actions";
import { getMemberEnv } from "@/server/workspace";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.board"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

const STATUS_TONE = { draft: "neutral", published: "success", archived: "neutral" } as const;

/**
 * One post of the notice board (D-80): the text, what it asks of the reader, and for those who
 * manage it the publishing actions and the read-confirmation report (who has read, who confirmed,
 * the share of the addressed people).
 */
export default async function BoardPostPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query, env, t, roles] = await Promise.all([
    params,
    searchParams,
    getMemberEnv(),
    getT("munkater.board"),
    getT("admin.users.wsRoles"),
  ]);
  const detail = await loadBoardPost(env, id);
  if (detail === null) notFound();
  const { post, manage, report } = detail;
  const teamName = new Map(detail.teams.map((x) => [x.id, x.name]));
  const audience =
    audienceLabels(post.audience, {
      everyone: t("audience.everyone"),
      role: (role) => roles(role),
      team: (teamId) => teamName.get(teamId) ?? null,
    }).join(", ") || t("audience.nobody");

  return (
    <article className="flex max-w-3xl flex-col gap-6" data-testid="board-detail">
      <Link
        href="/munkater/hirek"
        className="inline-flex min-h-11 w-fit items-center font-medium text-primary underline underline-offset-4"
      >
        {t("back")}
      </Link>
      <SavedNotice saved={query["mentve"] === "1"} />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
            {post.title}
          </h1>
          <p className="mt-1 mb-0 text-fs-4 text-muted">
            {post.publishedAt !== null ? (
              <FormattedDate value={post.publishedAt} format="relative" now={env.now} />
            ) : (
              t("draftSince")
            )}
            {detail.authorName ? ` · ${detail.authorName}` : ""} · {audience}
          </p>
        </div>
        {post.status !== "published" ? (
          <Badge tone={STATUS_TONE[post.status]}>{t(`status.${post.status}`)}</Badge>
        ) : null}
      </header>

      <RichTextContent doc={post.body} />

      {post.status === "published" || post.status === "archived" ? (
        <ReadReceipt
          markRead={markBoardRead.bind(null, id)}
          needsConfirmation={post.requiresConfirmation && post.status === "published"}
          confirmed={detail.receipt?.confirmedAt != null}
        />
      ) : null}

      {manage ? (
        <section
          aria-labelledby="board-manage"
          className="flex flex-col gap-3 border-t border-border pt-5"
          data-testid="board-manage"
        >
          <h2 id="board-manage" className="text-fs-5 font-semibold">
            {t("manage.title")}
          </h2>
          {post.status === "draft" ? (
            <p className="m-0 text-muted">{t("manage.draftHelp")}</p>
          ) : null}
          <div className="flex flex-wrap items-start gap-3">
            <PostActions
              status={post.status}
              publish={publishBoardPost.bind(null, id)}
              archive={archiveBoardPost.bind(null, id)}
            />
            {post.status !== "archived" ? (
              <ButtonLink
                href={`/munkater/hirek/${id}/szerkesztes`}
                variant="outline"
                data-testid="board-edit"
              >
                {t("manage.edit")}
              </ButtonLink>
            ) : null}
            {post.status === "draft" ? (
              <DeleteButton
                name={post.title}
                onDelete={deleteBoardPost.bind(null, id)}
                redirectTo="/munkater/hirek"
                size="md"
              />
            ) : null}
          </div>
        </section>
      ) : null}

      {report !== null ? (
        <section
          aria-labelledby="board-report"
          className="flex flex-col gap-3 border-t border-border pt-5"
          data-testid="board-report"
        >
          <h2 id="board-report" className="text-fs-5 font-semibold">
            {t("report.title")}
          </h2>
          <p className="m-0 text-fs-4" data-testid="board-report-summary">
            <strong className="tabular-nums">
              {t("report.percent", { percent: report.percent })}
            </strong>{" "}
            <span className="text-muted">
              {post.requiresConfirmation
                ? t("report.confirmedOf", { done: report.confirmed, total: report.recipients })
                : t("report.readOf", { done: report.read, total: report.recipients })}
            </span>
          </p>
          {detail.reportRows.length === 0 ? (
            <p className="m-0 text-muted">{t("report.nobody")}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">
              {detail.reportRows.map((r) => (
                <li
                  key={r.personId}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border py-2"
                  data-testid="board-report-row"
                >
                  <span className="font-medium">{r.name}</span>
                  {r.confirmedAt !== null ? (
                    <Badge tone="success">{t("report.confirmed")}</Badge>
                  ) : r.readAt !== null ? (
                    <Badge tone={post.requiresConfirmation ? "warning" : "success"}>
                      {t("report.read")}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">{t("report.notRead")}</Badge>
                  )}
                  {r.readAt !== null ? (
                    <span className="text-muted">
                      <FormattedDateTime value={r.confirmedAt ?? r.readAt} />
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </article>
  );
}
