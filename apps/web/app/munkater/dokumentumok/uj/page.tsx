import { notFound } from "next/navigation";
import { FolderForm } from "@/components/docs/folder-form";
import { getT } from "@/i18n/server";
import { getDocsEnv } from "@/server/docs";
import { saveFolder } from "@/server/docs-actions";
import { folderFormOptions } from "@/lib/docs/options";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.docs.form"), getT("common")]);
  return {
    title: `${t("newTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/** New folder (`docs.manage`). */
export default async function NewFolderPage() {
  const [env, t] = await Promise.all([getDocsEnv(), getT("munkater.docs.form")]);
  if (!env.canManage) notFound();
  const options = await folderFormOptions(env);
  return (
    <div className="flex flex-col gap-5" data-testid="docs-folder-new">
      <header>
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
          {t("newTitle")}
        </h1>
      </header>
      <FolderForm
        action={saveFolder.bind(null, "")}
        {...options}
        initial={{
          name: "",
          description: "",
          everyone: true,
          restricted: false,
          roles: [],
          teamIds: [],
        }}
        cancelHref="/munkater/dokumentumok"
      />
    </div>
  );
}
