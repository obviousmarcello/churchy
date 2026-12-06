import Link from "next/link";
import {
  Alert,
  Badge,
  ButtonLink,
  EmptyState,
  FormattedDate,
  FormattedDateTime,
} from "@churchy/ui";
import { DeleteButton } from "@/components/docs/delete-button";
import { UploadForm } from "@/components/docs/upload-form";
import { getT } from "@/i18n/server";
import { formatFileSize } from "@/lib/docs/files";
import { DOC_CATEGORIES } from "@/lib/docs/options";
import { getDocsEnv, readableFolder } from "@/server/docs";
import { deleteFile, deleteFolder, uploadFile } from "@/server/docs-actions";
import { downloadsOfFolder } from "@/server/docs-audit";

export async function generateMetadata({ params }: { params: Promise<{ folderId: string }> }) {
  const [{ folderId }, env, common] = await Promise.all([params, getDocsEnv(), getT("common")]);
  const folder = readableFolder(env, folderId);
  return {
    title: `${folder.name} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/** One folder: its files, and for managers the upload form, the settings and the download log. */
export default async function FolderPage({
  params,
  searchParams,
}: {
  params: Promise<{ folderId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ folderId }, env, t, cat, query] = await Promise.all([
    params,
    getDocsEnv(),
    getT("munkater.docs.folder"),
    getT("munkater.docs.category"),
    searchParams,
  ]);
  const folder = readableFolder(env, folderId);
  const [files, downloads, people, roleLabel] = await Promise.all([
    env.repos.documents.listFiles(env.ctx, { folderId: folder.id }),
    env.canManage ? downloadsOfFolder(env.tenantId, folder.id) : Promise.resolve([]),
    env.canManage ? env.repos.people.list(env.ctx) : Promise.resolve([]),
    getT("admin.users.wsRoles"),
  ]);
  const personName = new Map(
    people.map((p) => [p.id, `${p.familyName} ${p.givenName}`.trim()] as const),
  );
  const audience = folder.access.everyone
    ? [t("everyone")]
    : [
        ...folder.access.roles.map((r) => roleLabel(r)),
        ...folder.access.teamIds.map((id) => env.teams.get(id) ?? "").filter((n) => n !== ""),
      ];
  const categories = await Promise.all(
    DOC_CATEGORIES.map(async (value) => ({ value, label: cat(value) })),
  );

  return (
    <div className="flex flex-col gap-6" data-testid="docs-folder-page" data-folder={folder.name}>
      <nav aria-label={t("breadcrumb")}>
        <Link href="/munkater/dokumentumok" className="inline-flex min-h-11 items-center">
          {t("back")}
        </Link>
      </nav>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
            {folder.name}
          </h1>
          {folder.description !== "" ? (
            <p className="mt-1 max-w-[62ch] text-fs-4 text-muted">{folder.description}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-fs-2 text-muted">
            {folder.restricted ? <Badge tone="warning">{t("restricted")}</Badge> : null}
            <span>
              {t("whoCanOpen")}: <span data-testid="folder-audience">{audience.join(", ")}</span>
            </span>
          </div>
        </div>
        {env.canManage ? (
          <ButtonLink
            href={`/munkater/dokumentumok/${folder.id}/beallitasok`}
            variant="outline"
            data-testid="folder-settings"
          >
            {t("settings")}
          </ButtonLink>
        ) : null}
      </header>

      {query["feltoltve"] === "1" ? <Alert tone="success" title={t("uploaded")} /> : null}
      {folder.restricted ? (
        <Alert tone="info" title={t("restrictedTitle")}>
          <p>{t("restrictedBody")}</p>
        </Alert>
      ) : null}

      <section aria-labelledby="docs-files" className="flex flex-col gap-2">
        <h2 id="docs-files" className="m-0 text-fs-5 font-semibold">
          {t("files")}
        </h2>
        {files.length === 0 ? (
          <EmptyState size="sm" title={t("empty")} />
        ) : (
          <ul className="m-0 flex list-none flex-col border-b border-border p-0">
            {files.map((file) => (
              <li
                key={file.id}
                className="flex flex-wrap items-start justify-between gap-3 border-t border-border py-3"
                data-testid="docs-file"
                data-title={file.title}
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <a
                    href={`/munkater/dokumentumok/fajl/${file.id}`}
                    className="inline-flex min-h-11 items-center py-1 text-fs-4 font-semibold text-text no-underline hover:underline hover:underline-offset-4"
                    data-testid="docs-download"
                  >
                    {file.title}
                  </a>
                  <div className="flex flex-wrap items-center gap-2 text-fs-2 text-muted">
                    <Badge tone="neutral">{cat(file.category)}</Badge>
                    <span>{file.filename}</span>
                    <span>{formatFileSize(file.bytes)}</span>
                    <FormattedDate format="long" value={file.createdAt} />
                  </div>
                </div>
                {env.canManage ? (
                  <DeleteButton
                    run={deleteFile.bind(null, file.id)}
                    label={t("deleteFile")}
                    testId="docs-delete-file"
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {env.canManage ? (
        <>
          <section
            aria-labelledby="docs-upload"
            className="flex flex-col gap-3 border-t border-border pt-5"
          >
            <h2 id="docs-upload" className="m-0 text-fs-5 font-semibold">
              {t("upload")}
            </h2>
            <UploadForm action={uploadFile.bind(null, folder.id)} categories={categories} />
          </section>

          <section
            aria-labelledby="docs-log"
            className="flex flex-col gap-2 border-t border-border pt-5"
            data-testid="docs-download-log"
          >
            <h2 id="docs-log" className="m-0 text-fs-5 font-semibold">
              {t("downloadLog")}
            </h2>
            <p className="m-0 max-w-[62ch] text-fs-3 text-muted">{t("downloadLogHelp")}</p>
            {downloads.length === 0 ? (
              <p className="m-0 text-fs-3 text-muted">{t("noDownloads")}</p>
            ) : (
              <ul className="m-0 flex list-none flex-col border-b border-border p-0">
                {downloads.slice(0, 20).map((d) => (
                  <li
                    key={d.id}
                    className="flex flex-wrap gap-x-3 border-t border-border py-2 text-fs-3"
                    data-testid="download-entry"
                  >
                    <span className="font-semibold">
                      {personName.get(d.personId) ?? t("unknown")}
                    </span>
                    <span className="text-muted">
                      {files.find((f) => f.id === d.fileId)?.title ?? t("deletedFile")}
                    </span>
                    <FormattedDateTime value={d.at} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {files.length === 0 ? (
            <section className="border-t border-border pt-5">
              <DeleteButton
                run={deleteFolder.bind(null, folder.id)}
                label={t("deleteFolder")}
                testId="docs-delete-folder"
                redirectTo="/munkater/dokumentumok"
              />
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
