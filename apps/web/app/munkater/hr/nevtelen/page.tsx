import { CodeForm } from "@/components/hr/anonymous-forms";
import { getT } from "@/i18n/server";
import { openAnonymousThread } from "@/server/hr-anonymous-actions";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.hr.anonymous"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

/** Follow up an anonymous ticket with its reference number and one-time code (D-74 AC3). */
export default async function AnonymousFollowUpPage() {
  const t = await getT("munkater.hr.anonymous");
  return (
    <div className="flex flex-col gap-5" data-testid="hr-anonymous">
      <header>
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">{t("title")}</h1>
        <p className="mt-1 max-w-[62ch] text-fs-4 text-muted">{t("lead")}</p>
      </header>
      <CodeForm action={openAnonymousThread} />
    </div>
  );
}
