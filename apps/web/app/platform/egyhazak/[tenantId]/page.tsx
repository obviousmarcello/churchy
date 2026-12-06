import Link from "next/link";
import { notFound } from "next/navigation";
import { formatHuf } from "@churchy/hu";
import { Alert, Button, Checkbox, Select, StatusPill } from "@churchy/ui";
import { AdminHeader } from "@/components/admin/admin-page";
import { ChurchForm } from "@/components/platform/church-form";
import { getT } from "@/i18n/server";
import { canServer } from "@/lib/permissions/server";
import { websiteField, workspaceField, workspaceModuleId } from "@/lib/plans/modules";
import { getChurchView } from "@/server/platform-console";
import { saveChurchModulesAction, saveChurchPlanAction } from "@/server/platform-console-actions";
import { getActor } from "@/server/session";

type Params = { tenantId: string };

async function load(tenantId: string) {
  if (!(await canServer("platform.tenant.view", { kind: "platform" }))) notFound();
  const actor = await getActor();
  const view = await getChurchView(actor.kind === "platform" ? actor.userId : "", tenantId);
  if (view === null) notFound();
  return view;
}

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const [view, common] = await Promise.all([params.then((p) => load(p.tenantId)), getT("common")]);
  return {
    title: `${view.summary.name} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/** A module row ready to render: label and parent label already translated. */
interface ModuleLine {
  readonly key: string;
  readonly label: string;
  readonly field: string;
  readonly parentLabel: string | null;
  readonly entitled: boolean;
  readonly switchedOn: boolean;
  readonly parentOn: boolean;
  readonly effective: boolean;
}

const PLAN_RESULTS = ["ok", "unchanged", "covered", "notAllowed", "notFound", "denied"] as const;
const MODULE_RESULTS = ["ok", "unchanged", "notFound", "denied"] as const;

/** One church (operators only): plan, Munkatér plan and every module's state. No content. */
export default async function ChurchPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { tenantId } = await params;
  const view = await load(tenantId);
  const query = await searchParams;
  const t = await getT("platform.tenants");
  const mayManage = await canServer("platform.tenant.manage", { kind: "platform" });
  const { summary } = view;

  const part = query["resz"];
  const outcome = typeof query["eredmeny"] === "string" ? query["eredmeny"] : "";
  const planResult = part === "plan" ? PLAN_RESULTS.find((r) => r === outcome) : undefined;
  const modulesResult = part === "modules" ? MODULE_RESULTS.find((r) => r === outcome) : undefined;
  const tone = (r: string) => (r === "ok" ? "success" : r === "unchanged" ? "info" : "danger");

  const planOption = (p: { key: string; name: string; priceMonthly: number }) => ({
    value: p.key,
    label: t("detail.plan.option", { name: p.name, price: formatHuf(p.priceMonthly) }),
  });

  const websiteLines: ModuleLine[] = view.website.map((r) => ({
    ...r,
    label: t(`detail.modules.website.${r.key}`),
    field: websiteField(r.key),
    parentLabel: null,
  }));
  const workspaceLines: ModuleLine[] = view.workspace.map((r) => ({
    ...r,
    label: t(`detail.modules.workspace.${workspaceModuleId(r.key)}`),
    field: workspaceField(r.key),
    parentLabel:
      r.parent === null ? null : t(`detail.modules.workspace.${workspaceModuleId(r.parent)}`),
  }));

  const moduleTable = (title: string, id: string, lines: readonly ModuleLine[]) => (
    <section className="grid gap-2" aria-labelledby={id} data-testid={`${id}-table`}>
      <h3 id={id} className="m-0 text-fs-4 font-semibold">
        {title}
      </h3>
      <div
        role="region"
        aria-label={title}
        tabIndex={0}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--c-focus)"
      >
        <table className="w-full border-collapse text-left text-fs-3">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="text-fs-2 text-muted">
              <th scope="col" className="pr-4 pb-2 font-semibold">
                {t("detail.modules.columns.module")}
              </th>
              <th scope="col" className="pr-4 pb-2 font-semibold">
                {t("detail.modules.columns.plan")}
              </th>
              <th scope="col" className="pr-4 pb-2 font-semibold">
                {t("detail.modules.columns.switch")}
              </th>
              <th scope="col" className="pb-2 font-semibold">
                {t("detail.modules.columns.state")}
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr
                key={line.key}
                className="border-t border-border align-top"
                data-testid="module-row"
                data-module={line.key}
                data-entitled={line.entitled}
                data-effective={line.effective}
              >
                <th scope="row" className="py-2 pr-4 text-left font-normal">
                  {line.label}
                  {line.parentLabel !== null ? (
                    <span className="block text-fs-2 text-muted">
                      {t("detail.modules.parent", { parent: line.parentLabel })}
                    </span>
                  ) : null}
                </th>
                <td className="py-2 pr-4">
                  {line.entitled ? (
                    <span className="text-fs-2 text-muted">{t("detail.modules.inPlan")}</span>
                  ) : (
                    <StatusPill status="warning">{t("detail.modules.locked")}</StatusPill>
                  )}
                </td>
                <td className="py-2 pr-4">
                  {line.entitled ? (
                    <Checkbox
                      name={line.field}
                      label={t("detail.modules.switchLabel", { module: line.label })}
                      defaultChecked={line.switchedOn}
                      disabled={!mayManage}
                      wrapperClassName="[&_label>span:last-child]:sr-only"
                    />
                  ) : (
                    <span className="text-fs-2 text-muted">{t("detail.modules.lockedSwitch")}</span>
                  )}
                </td>
                <td className="py-2">
                  <StatusPill status={line.effective ? "success" : "neutral"}>
                    {line.effective
                      ? t("detail.modules.effectiveOn")
                      : t("detail.modules.effectiveOff")}
                  </StatusPill>
                  {line.entitled && line.switchedOn && !line.parentOn ? (
                    <span className="block text-fs-2 text-muted">
                      {t("detail.modules.parentOff")}
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );

  const planLocked = !mayManage || view.coveredByDeal;

  return (
    <div className="grid gap-8" data-testid="platform-church" data-tenant={summary.id}>
      <p className="m-0">
        <Link href="/platform/egyhazak" className="font-semibold text-primary underline">
          {t("detail.back")}
        </Link>
      </p>
      <AdminHeader title={summary.name} lead={t("detail.lead")} />
      <dl
        className="m-0 grid gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-5"
        data-testid="church-facts"
      >
        <div>
          <dt className="text-fs-2 text-muted">{t("detail.facts.slug")}</dt>
          <dd className="m-0">{summary.slug}</dd>
        </div>
        <div>
          <dt className="text-fs-2 text-muted">{t("detail.facts.denomination")}</dt>
          <dd className="m-0">{t(`denominations.${summary.denomination}`)}</dd>
        </div>
        <div>
          <dt className="text-fs-2 text-muted">{t("detail.facts.status")}</dt>
          <dd className="m-0">{t(`status.${summary.status}`)}</dd>
        </div>
        <div>
          <dt className="text-fs-2 text-muted">{t("detail.facts.website")}</dt>
          <dd className="m-0" data-testid="church-website-plan">
            {summary.websitePlanName}
          </dd>
        </div>
        <div>
          <dt className="text-fs-2 text-muted">{t("detail.facts.workspace")}</dt>
          <dd className="m-0" data-testid="church-workspace-plan">
            {summary.workspacePlanName ?? t("table.noTier")}
          </dd>
        </div>
      </dl>

      <section className="grid max-w-2xl gap-4" aria-labelledby="plan-h" data-testid="church-plan">
        <h2 id="plan-h" className="m-0 text-fs-5 font-semibold">
          {t("detail.plan.title")}
        </h2>
        <p className="m-0 text-muted">{t("detail.plan.lead")}</p>
        {planResult !== undefined ? (
          <Alert
            tone={tone(planResult)}
            title={t(`detail.result.plan.${planResult}`)}
            data-testid="plan-result"
          />
        ) : null}
        {view.coveredByDeal ? <Alert tone="info" title={t("detail.plan.covered")} /> : null}
        <ChurchForm
          tenantId={summary.id}
          part="plan"
          action={saveChurchPlanAction.bind(null, summary.id)}
          className="grid gap-4"
        >
          <Select
            name="websitePlan"
            label={t("detail.plan.websiteLabel")}
            defaultValue={view.currentWebsitePlanKey}
            options={view.websitePlans.map(planOption)}
            disabled={planLocked}
          />
          <Select
            name="workspacePlan"
            label={t("detail.plan.workspaceLabel")}
            defaultValue={view.currentWorkspacePlanKey ?? "none"}
            options={[
              { value: "none", label: t("detail.plan.noWorkspace") },
              ...view.workspacePlans.map(planOption),
            ]}
            disabled={planLocked}
          />
          {planLocked ? null : (
            <div>
              <Button type="submit" data-testid="plan-save">
                {t("detail.plan.save")}
              </Button>
            </div>
          )}
        </ChurchForm>
      </section>

      <section className="grid gap-4" aria-labelledby="modules-h" data-testid="church-modules">
        <h2 id="modules-h" className="m-0 text-fs-5 font-semibold">
          {t("detail.modules.title")}
        </h2>
        <p className="m-0 max-w-prose text-muted">{t("detail.modules.lead")}</p>
        {modulesResult !== undefined ? (
          <Alert
            tone={tone(modulesResult)}
            title={t(`detail.result.modules.${modulesResult}`)}
            data-testid="modules-result"
          />
        ) : null}
        <ChurchForm
          tenantId={summary.id}
          part="modules"
          action={saveChurchModulesAction.bind(null, summary.id)}
          className="grid gap-8"
        >
          {moduleTable(t("detail.modules.websiteTitle"), "modules-website", websiteLines)}
          {moduleTable(t("detail.modules.workspaceTitle"), "modules-workspace", workspaceLines)}
          {mayManage ? (
            <div>
              <Button type="submit" data-testid="modules-save">
                {t("detail.modules.save")}
              </Button>
            </div>
          ) : null}
        </ChurchForm>
      </section>
    </div>
  );
}
