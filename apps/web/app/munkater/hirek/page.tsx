import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, ButtonLink, EmptyState, FormattedDate } from "@churchy/ui";
import { can } from "@churchy/policy";
import { getT } from "@/i18n/server";
import { audienceLabels } from "@/lib/board/audience";
import { loadBoard, type BoardListItem } from "@/server/board";
import { getMemberEnv } from "@/server/workspace";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.board"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

/**
 * *Belső hírek* (FR-508, D-80): posts for the people of the church, targeted to roles and teams.
 * Readers see what is addressed to them and what still needs them; those who write also see the
 * drafts and how many of the addressed people have read each post.
 */
export default async function BoardPage() {
  const [env, t, roles] = await Promise.all([
    getMemberEnv(),
    getT("munkater.board"),
    getT("admin.users.wsRoles"),
  ]);
  const everyone = { everyone: true, roles: [], teamIds: [] };
  if (
    !can(env.actor, "board.view", {
      tenantId: env.tenantId,
      audience: everyone,
      authorPersonId: null,
    })
  ) {
    notFound();
  }
  const [board, teams] = await Promise.all([loadBoard(env), env.repos.teams.list(env.ctx)]);
  const teamName = new Map(teams.map((x) => [x.id, x.name]));
  const audience = (item: BoardListItem) =>
    audienceLabels(item.post.audience, {
      everyone: t("audience.everyone"),
      role: (role) => roles(role),
      team: (id) => teamName.get(id) ?? null,
    }).join(", ") || t("audience.nobody");

  const row = (item: BoardListItem) => (
    <li
      key={item.post.id}
      className="flex flex-col gap-1 border-t border-border py-4"
      data-testid="board-post"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link
          href={`/munkater/hirek/${item.post.id}`}
          className="text-fs-4 font-semibold text-text underline-offset-4 hover:underline"
        >
          {item.post.title}
        </Link>
        {item.post.status === "published" && item.state === "unread" ? (
          <Badge tone="info" data-testid="board-new">
            {t("state.unread")}
          </Badge>
        ) : null}
        {item.post.status === "published" && item.state === "toConfirm" ? (
          <Badge tone="warning" data-testid="board-to-confirm">
            {t("state.toConfirm")}
          </Badge>
        ) : null}
      </div>
      <p className="m-0 text-muted">
        {item.post.publishedAt !== null ? (
          <FormattedDate value={item.post.publishedAt} format="relative" now={env.now} />
        ) : (
          t("draftSince")
        )}
        {item.authorName ? ` · ${item.authorName}` : ""} · {audience(item)}
        {item.percent !== null ? (
          <>
            {" · "}
            <span data-testid="board-percent">{t("percentRead", { percent: item.percent })}</span>
          </>
        ) : null}
      </p>
    </li>
  );

  const nothing = board.published.length === 0 && board.drafts.length === 0;
  return (
    <div className="flex flex-col gap-6" data-testid="board-page">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
            {t("title")}
          </h1>
          <p className="mt-1 text-fs-4 text-muted">{t("lead")}</p>
        </div>
        {board.canWrite ? (
          <ButtonLink href="/munkater/hirek/uj" data-testid="board-new-post">
            {t("new")}
          </ButtonLink>
        ) : null}
      </header>

      {nothing ? <EmptyState title={t("empty")} description={t("emptyBody")} /> : null}

      {board.published.length > 0 ? (
        <section aria-labelledby="board-published" data-testid="board-published">
          <h2 id="board-published" className="text-fs-5 font-semibold">
            {t("published")}
            {board.unread > 0 ? (
              <span className="ml-2 text-fs-3 font-normal text-muted">
                {t("unreadCount", { count: board.unread })}
              </span>
            ) : null}
          </h2>
          <ul className="m-0 mt-2 list-none p-0">{board.published.map(row)}</ul>
        </section>
      ) : null}

      {board.drafts.length > 0 ? (
        <section
          aria-labelledby="board-drafts"
          className="border-t border-border pt-5"
          data-testid="board-drafts"
        >
          <h2 id="board-drafts" className="text-fs-5 font-semibold">
            {t("drafts")}
          </h2>
          <ul className="m-0 mt-2 list-none p-0">{board.drafts.map(row)}</ul>
        </section>
      ) : null}

      {board.archived.length > 0 ? (
        <section
          aria-labelledby="board-archived"
          className="border-t border-border pt-5"
          data-testid="board-archived"
        >
          <details>
            <summary className="min-h-11 cursor-pointer py-2 text-fs-5 font-semibold">
              <span id="board-archived">{t("archived", { count: board.archived.length })}</span>
            </summary>
            <ul className="m-0 mt-2 list-none p-0">{board.archived.map(row)}</ul>
          </details>
        </section>
      ) : null}
    </div>
  );
}
