import Link from "next/link";
import { Badge, ButtonLink, EmptyState, FormattedDate } from "@churchy/ui";
import { Button, Input } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { getDocsEnv } from "@/server/docs";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.docs.list"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

/**
 * The internal documents library (*Belső dokumentumtár*, FR-507): the folders the actor may open,
 * and a full-text search over titles and PDF text that only looks into those folders.
 */
export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [env, t, query] = await Promise.all([
    getDocsEnv(),
    getT("munkater.docs.list"),
    searchParams,
  ]);
  const raw = query["q"];
  const text = (typeof raw === "string" ? raw : "").trim().slice(0, 100);
  const readableIds = env.readable.map((f) => f.id);
  const [files, hits, cat] = await Promise.all([
    env.repos.documents.listFiles(env.ctx, { folderIds: readableIds }),
    text === ""
      ? Promise.resolve([])
      : env.repos.documents.search(env.ctx, { text, folderIds: readableIds }),
    getT("munkater.docs.category"),
  ]);
  const folderName = new Map(env.readable.map((f) => [f.id, f.name]));
  const counts = new Map<string, number>();
  for (const f of files) counts.set(f.folderId, (counts.get(f.folderId) ?? 0) + 1);

  return (
    <div className="flex flex-col gap-6" data-testid="docs-page">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
            {t("title")}
          </h1>
          <p className="mt-1 max-w-[62ch] text-fs-4 text-muted">{t("lead")}</p>
        </div>
        {env.canManage ? (
          <ButtonLink href="/munkater/dokumentumok/uj" data-testid="docs-new-folder">
            {t("newFolder")}
          </ButtonLink>
        ) : null}
      </header>

      <form
        role="search"
        method="get"
        className="flex max-w-xl flex-wrap items-end gap-3"
        data-testid="docs-search"
      >
        <div className="min-w-0 flex-1 basis-60">
          <Input
            name="q"
            type="search"
            label={t("searchLabel")}
            help={t("searchHelp")}
            defaultValue={text}
            autoComplete="off"
          />
        </div>
        <Button type="submit" variant="secondary" data-testid="docs-search-submit">
          {t("search")}
        </Button>
      </form>

      {text !== "" ? (
        <section
          aria-labelledby="docs-results"
          data-testid="docs-results"
          className="flex flex-col gap-2"
        >
          <h2 id="docs-results" className="m-0 text-fs-5 font-semibold">
            {t("results", { count: hits.length, query: text })}
          </h2>
          {hits.length === 0 ? (
            <EmptyState size="sm" title={t("noResults")} />
          ) : (
            <ul className="m-0 flex list-none flex-col border-b border-border p-0">
              {hits.map((hit) => (
                <li
                  key={hit.file.id}
                  className="flex flex-col gap-1 border-t border-border py-3"
                  data-testid="docs-hit"
                >
                  <a
                    href={`/munkater/dokumentumok/fajl/${hit.file.id}`}
                    className="inline-flex min-h-11 items-center py-1 text-fs-4 font-semibold text-text no-underline hover:underline hover:underline-offset-4"
                  >
                    {hit.file.title}
                  </a>
                  {hit.snippet !== null ? (
                    <p className="m-0 max-w-[70ch] text-fs-3 text-muted">{hit.snippet}</p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2 text-fs-2 text-muted">
                    <Link href={`/munkater/dokumentumok/${hit.file.folderId}`}>
                      {folderName.get(hit.file.folderId)}
                    </Link>
                    <Badge tone="neutral">{cat(hit.file.category)}</Badge>
                    <span>{hit.matchedIn === "title" ? t("foundInTitle") : t("foundInText")}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <section aria-labelledby="docs-folders" className="flex flex-col gap-2">
        <h2 id="docs-folders" className="m-0 text-fs-5 font-semibold">
          {t("folders")}
        </h2>
        {env.readable.length === 0 ? (
          <EmptyState size="sm" title={t("empty")} />
        ) : (
          <ul className="m-0 flex list-none flex-col border-b border-border p-0">
            {env.readable.map((folder) => (
              <li
                key={folder.id}
                className="flex flex-col gap-1 border-t border-border py-3"
                data-testid="docs-folder"
                data-folder={folder.name}
              >
                <Link
                  href={`/munkater/dokumentumok/${folder.id}`}
                  className="inline-flex min-h-11 items-center py-1 text-fs-4 font-semibold text-text no-underline hover:underline hover:underline-offset-4"
                >
                  {folder.name}
                </Link>
                {folder.description !== "" ? (
                  <p className="m-0 max-w-[70ch] text-fs-3 text-muted">{folder.description}</p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2 text-fs-2 text-muted">
                  {folder.restricted ? <Badge tone="warning">{t("restricted")}</Badge> : null}
                  {!folder.access.everyone && !folder.restricted ? (
                    <Badge tone="neutral">{t("limited")}</Badge>
                  ) : null}
                  <span>{t("fileCount", { count: counts.get(folder.id) ?? 0 })}</span>
                  <span>
                    {t("updated")} <FormattedDate format="long" value={folder.updatedAt} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
