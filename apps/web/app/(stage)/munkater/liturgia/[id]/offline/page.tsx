import { notFound } from "next/navigation";
import { formatPersonName } from "@churchy/hu";
import { FormattedDate, FormattedTime } from "@churchy/ui";
import { OfflinePlanBanner } from "@/components/worship/offline-plan-banner";
import { getT } from "@/i18n/server";
import { offlineFilePath, offlineDataPath } from "@/lib/offline-plans/shared";
import { formatChord } from "@/lib/worship/music";
import { getMemberEnv } from "@/server/workspace";
import { requireWorkspaceModule } from "@/server/workspace-nav";
import { canViewPlan, planAssignments, planViewResources, planWhen } from "@/server/worship";
import { buildOfflinePlanData, planAttachments } from "@/server/worship/offline";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.offlinePlans.view"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

/**
 * The offline-friendly, read-only view of one plan (D-69 AC3): items, notes, the team's names and
 * links to the saved attachments. Plain server HTML with one small client component (the banner and
 * the reconnect check); the service worker serves it from the plan's cache when the device is
 * offline. It shows exactly what the signed-in user may see on the plan page, nothing more.
 */
export default async function OfflinePlanPage({ params }: { params: Promise<{ id: string }> }) {
  await requireWorkspaceModule("ws.worship");
  const { id } = await params;
  const [env, t] = await Promise.all([getMemberEnv(), getT("munkater.offlinePlans.view")]);
  const { repos, ctx, actor, tenantId } = env;
  const loaded = await repos.servicePlans.get(ctx, id);
  if (loaded === null) notFound();
  const { plan, items } = loaded;
  const assignments = await planAssignments(repos, ctx, plan);
  if (!canViewPlan(actor, planViewResources(tenantId, assignments))) notFound();

  const [when, people, attachments, data] = await Promise.all([
    planWhen(env, plan),
    repos.people.list(ctx, { active: true }),
    planAttachments(repos, ctx, plan, items),
    buildOfflinePlanData(repos, ctx, plan, items),
  ]);
  const nameOf = new Map(
    people.map((p) => [
      p.id,
      formatPersonName({ familyName: p.familyName, givenName: p.givenName }),
    ]),
  );
  const fileOf = new Map(attachments.map((a) => [a.attachment.id, a.attachment]));
  const planFiles = attachments.filter((a) => a.itemIds.length === 0);

  return (
    <main
      className="mx-auto flex max-w-3xl flex-col gap-5 p-4 sm:p-6"
      data-testid="offline-plan"
      data-plan-id={plan.id}
      data-updated-at={plan.updatedAt}
    >
      <OfflinePlanBanner planId={plan.id} dataPath={offlineDataPath(plan.id)} />
      <header className="flex flex-col gap-1">
        <h1 className="m-0 text-[2rem] leading-tight font-bold">{plan.title}</h1>
        <p className="m-0 text-fs-4">
          {when.startsAt ? (
            <>
              <FormattedDate value={when.startsAt} format="long" />{" "}
              <FormattedTime value={when.startsAt} />
            </>
          ) : null}
          {when.locationName ? <span className="text-muted"> · {when.locationName}</span> : null}
        </p>
        <p className="m-0 text-muted">
          {t("leader", { name: nameOf.get(plan.leaderPersonId) ?? "" })}
        </p>
        {plan.notes ? <p className="m-0 whitespace-pre-line">{plan.notes}</p> : null}
      </header>

      <section aria-labelledby="off-items-h" className="flex flex-col gap-2">
        <h2 id="off-items-h" className="font-heading text-fs-5 font-bold">
          {t("items")}
        </h2>
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {data.items.map((i, n) => (
            <li
              key={i.id}
              className="flex flex-col gap-1 rounded-card border border-hairline bg-surface-raised p-3"
              data-testid="offline-item"
            >
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-muted">{n + 1}.</span>
                <span className="font-semibold">{i.title}</span>
                {i.keyOverride ? (
                  <span className="text-muted">{formatChord(i.keyOverride, "hu")}</span>
                ) : null}
                {i.verses ? <span className="text-muted">{i.verses}</span> : null}
                {i.responsiblePersonId ? (
                  <span className="text-muted">{nameOf.get(i.responsiblePersonId) ?? ""}</span>
                ) : null}
              </div>
              {i.notes ? <p className="m-0 whitespace-pre-line text-muted">{i.notes}</p> : null}
              {i.attachmentIds.length > 0 ? (
                <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
                  {i.attachmentIds.map((aid) => {
                    const a = fileOf.get(aid);
                    return a ? (
                      <li key={aid}>
                        <a href={offlineFilePath(plan.id, aid)} className="underline">
                          {a.label}
                        </a>
                      </li>
                    ) : null;
                  })}
                </ul>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      {planFiles.length > 0 ? (
        <section aria-labelledby="off-files-h" className="flex flex-col gap-2">
          <h2 id="off-files-h" className="font-heading text-fs-5 font-bold">
            {t("files")}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {planFiles.map(({ attachment }) => (
              <li key={attachment.id}>
                <a href={offlineFilePath(plan.id, attachment.id)} className="underline">
                  {attachment.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
