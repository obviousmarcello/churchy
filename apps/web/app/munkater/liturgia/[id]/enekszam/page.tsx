import { notFound } from "next/navigation";
import { ButtonLink, FormattedDate, FormattedTime } from "@churchy/ui";
import { PrintTrigger } from "@/components/worship/print-trigger";
import { getT } from "@/i18n/server";
import { getMemberEnv } from "@/server/workspace";
import { requireWorkspaceModule } from "@/server/workspace-nav";
import { loadPlanSheet } from "@/server/worship-print";
import "@/components/worship/plan-print.css";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.planReports.board"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

/**
 * *Énekszám-tábla* (D-70 AC1): the hymn numbers of a plan in order, in large type, for the
 * congregation. Shows only titles and hymnal numbers (no names, notes or keys), so it is the same
 * for everyone who may view the plan. `?tajolas=fekvo` prints on A4 landscape, the default is
 * portrait.
 */
export default async function HymnBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireWorkspaceModule("ws.worship");
  const [{ id }, query, env, t] = await Promise.all([
    params,
    searchParams,
    getMemberEnv(),
    getT("munkater.planReports.board"),
  ]);
  const sheet = await loadPlanSheet(env, id);
  if (sheet === null) notFound();
  const landscape = query["tajolas"] === "fekvo";

  return (
    <div
      className="flex max-w-5xl flex-col gap-5"
      data-print-page={landscape ? "hymn-board-landscape" : "hymn-board"}
      data-testid="hymn-board"
    >
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <ButtonLink href={`/munkater/liturgia/${id}`} variant="outline" size="sm">
          {t("back")}
        </ButtonLink>
        <ButtonLink
          href={`/munkater/liturgia/${id}/enekszam${landscape ? "" : "?tajolas=fekvo"}`}
          variant="outline"
          size="sm"
        >
          {landscape ? t("portrait") : t("landscape")}
        </ButtonLink>
        <PrintTrigger label={t("print")} />
      </div>

      <header className="flex flex-col gap-1">
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
          {sheet.plan.title}
        </h1>
        {sheet.startsAt ? (
          <p className="m-0 text-fs-4">
            <FormattedDate value={sheet.startsAt} format="long" />{" "}
            <FormattedTime value={sheet.startsAt} />
          </p>
        ) : null}
      </header>

      {sheet.board.length === 0 ? (
        <p className="text-muted">{t("empty")}</p>
      ) : (
        <ol className="m-0 flex list-none flex-col p-0" data-testid="hymn-board-list">
          {sheet.board.map((e) => (
            <li key={e.id} className="board-entry flex flex-col gap-1 py-3">
              <span className="text-fs-5 font-semibold">{e.title}</span>
              {e.refs.length > 0 ? (
                <span className="board-number" data-testid="hymn-board-number">
                  {e.refs.map((r) => `${r.abbreviation} ${r.number}`).join(" · ")}
                </span>
              ) : (
                <span className="text-muted">{t("noNumber")}</span>
              )}
              {e.verses ? (
                <span className="text-fs-5">{t("verses", { verses: e.verses })}</span>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
