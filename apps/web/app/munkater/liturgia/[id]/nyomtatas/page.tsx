import { notFound } from "next/navigation";
import { formatDecimal } from "@churchy/hu";
import { Badge, ButtonLink, FormattedDate, FormattedTime } from "@churchy/ui";
import { PrintTrigger } from "@/components/worship/print-trigger";
import { getEntryLabels } from "@/components/workspace/entry-labels";
import { getT } from "@/i18n/server";
import { formatChord } from "@/lib/worship/music";
import { getMemberEnv } from "@/server/workspace";
import { requireWorkspaceModule } from "@/server/workspace-nav";
import { loadPlanSheet } from "@/server/worship-print";
import "@/components/worship/plan-print.css";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.planReports.sheet"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

const minutes = (s: number) => formatDecimal(Math.round((s / 60) * 10) / 10);

/**
 * Team sheet of a plan (D-70 AC1): the order of service with times, songs and keys, the people
 * and the notes, on one A4 page ready for *Nyomtatás / PDF*. Who may open it and whether the
 * internal notes show is decided in `loadPlanSheet` with `can()`; a plan the actor may not view is
 * a 404.
 */
export default async function PlanSheetPage({ params }: { params: Promise<{ id: string }> }) {
  await requireWorkspaceModule("ws.worship");
  const [{ id }, env, t, tWorship, labels] = await Promise.all([
    params,
    getMemberEnv(),
    getT("munkater.planReports.sheet"),
    getT("munkater.worship"),
    getEntryLabels(),
  ]);
  const sheet = await loadPlanSheet(env, id);
  if (sheet === null) notFound();
  const { plan } = sheet;
  const showTimes = sheet.startsAt !== null;

  return (
    <div
      className="flex max-w-4xl flex-col gap-5"
      data-print-page="plan-sheet"
      data-testid="plan-sheet"
    >
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <ButtonLink href={`/munkater/liturgia/${id}`} variant="outline" size="sm">
          {t("back")}
        </ButtonLink>
        <PrintTrigger label={t("print")} />
        <ButtonLink
          href={`/munkater/liturgia/${id}/enekszam`}
          variant="outline"
          size="sm"
          className="ml-auto"
        >
          {t("openBoard")}
        </ButtonLink>
      </div>

      <header className="flex flex-col gap-1">
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em] print:text-[18pt]">
          {plan.title}
        </h1>
        <p className="m-0 text-fs-4">
          {sheet.startsAt ? (
            <>
              <FormattedDate value={sheet.startsAt} format="long" />{" "}
              <FormattedTime value={sheet.startsAt} />
              {sheet.locationName ? ` · ${sheet.locationName}` : ""}
            </>
          ) : null}
        </p>
        <p className="m-0 text-muted">{t("leader", { name: sheet.leader })}</p>
        {plan.status !== "approved" && plan.status !== "locked" ? (
          <p className="m-0 font-semibold" data-testid="plan-sheet-unapproved">
            <Badge tone="warning">{labels.planStatus[plan.status]}</Badge> {t("unapproved")}
          </p>
        ) : null}
      </header>

      <section aria-labelledby="sheet-items-h" className="flex flex-col gap-2">
        <h2 id="sheet-items-h" className="font-heading text-fs-5 font-bold">
          {t("items")}
        </h2>
        <table data-testid="plan-sheet-items">
          <thead>
            <tr>
              <th scope="col">{t("columns.number")}</th>
              {showTimes ? <th scope="col">{t("columns.time")}</th> : null}
              <th scope="col">{t("columns.item")}</th>
              <th scope="col">{t("columns.song")}</th>
              <th scope="col">{t("columns.responsible")}</th>
              <th scope="col">{t("columns.duration")}</th>
            </tr>
          </thead>
          <tbody>
            {sheet.items.map((i, n) => (
              <tr key={i.id}>
                <td>{n + 1}.</td>
                {showTimes ? (
                  <td>{i.startsAt ? <FormattedTime value={i.startsAt} /> : null}</td>
                ) : null}
                <td>
                  <span className="font-semibold">{i.title}</span>
                  <br />
                  <span className="text-muted">{tWorship(`editor.types.${i.type}`)}</span>
                  {i.notes ? (
                    <>
                      <br />
                      <span data-testid="plan-sheet-item-note">{i.notes}</span>
                    </>
                  ) : null}
                </td>
                <td>
                  {i.hymnalRefs.join(", ")}
                  {i.key ? ` ${t("key", { key: formatChord(i.key, "hu") })}` : ""}
                  {i.verses ? (
                    <>
                      <br />
                      {t("verses", { verses: i.verses })}
                    </>
                  ) : null}
                </td>
                <td>{i.responsible}</td>
                <td>{i.durationS ? t("minutes", { minutes: minutes(i.durationS) }) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="m-0 font-semibold">
          {t("total", { minutes: minutes(sheet.totalSeconds) })}
        </p>
      </section>

      {sheet.team.length > 0 ? (
        <section aria-labelledby="sheet-team-h" className="flex flex-col gap-2" data-print="keep">
          <h2 id="sheet-team-h" className="font-heading text-fs-5 font-bold">
            {t("team")}
          </h2>
          <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
            {sheet.team.map((row) => (
              <div key={row.position} className="contents">
                <dt className="font-semibold">{row.position}</dt>
                <dd className="m-0">{row.people.join(", ")}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {sheet.notes ? (
        <section aria-labelledby="sheet-notes-h" className="flex flex-col gap-2" data-print="keep">
          <h2 id="sheet-notes-h" className="font-heading text-fs-5 font-bold">
            {t("notes")}
          </h2>
          <p className="m-0 whitespace-pre-line" data-testid="plan-sheet-notes">
            {sheet.notes}
          </p>
        </section>
      ) : null}
    </div>
  );
}
