import { notFound } from "next/navigation";
import { FolderForm } from "@/components/docs/folder-form";
import { getT } from "@/i18n/server";
import { folderFormOptions } from "@/lib/docs/options";
import { getDocsEnv, readableFolder } from "@/server/docs";
import { saveFolder } from "@/server/docs-actions";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.docs.form"), getT("common")]);
  return {
    title: `${t("editTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/** Folder settings: name and audience (`docs.manage` and read access to the folder). */
export default async function FolderSettingsPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  const [{ folderId }, env, t] = await Promise.all([
    params,
    getDocsEnv(),
    getT("munkater.docs.form"),
  ]);
  const folder = readableFolder(env, folderId);
  if (!env.canManage) notFound();
  const options = await folderFormOptions(env);
  return (
    <div className="flex flex-col gap-5" data-testid="docs-folder-settings">
      <header>
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
          {t("editTitle")}
        </h1>
        <p className="mt-1 text-fs-4 text-muted">{folder.name}</p>
      </header>
      <FolderForm
        action={saveFolder.bind(null, folder.id)}
        {...options}
        initial={{
          name: folder.name,
          description: folder.description,
          everyone: folder.access.everyone,
          restricted: folder.restricted,
          roles: folder.access.roles,
          teamIds: folder.access.teamIds,
        }}
        cancelHref={`/munkater/dokumentumok/${folder.id}`}
      />
    </div>
  );
}
