import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, Input, Select, StatusPill } from "@churchy/ui";
import { AdminHeader } from "@/components/admin/admin-page";
import { DataTable } from "@/components/admin/data-table";
import { getT } from "@/i18n/server";
import { canServer } from "@/lib/permissions/server";
import { CHURCH_SORTS, listChurches, type ChurchSort } from "@/server/platform-console";
import { getActor } from "@/server/session";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("platform.tenants"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

/** *Egyházak* (operators only): every church with its plan, tier and status; search and sort. */
export default async function ChurchesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await canServer("platform.tenant.view", { kind: "platform" }))) notFound();
  const params = await searchParams;
  const q = first(params["q"]).slice(0, 100);
  const sortParam = first(params["rendez"]);
  const sort: ChurchSort = (CHURCH_SORTS as readonly string[]).includes(sortParam)
    ? (sortParam as ChurchSort)
    : "name";
  const dir = first(params["irany"]) === "desc" ? "desc" : "asc";

  const [t, actor] = await Promise.all([getT("platform.tenants"), getActor()]);
  const operatorId = actor.kind === "platform" ? actor.userId : "";
  const rows = await listChurches(operatorId, { q, sort, dir });

  return (
    <div className="grid gap-6" data-testid="platform-churches">
      <AdminHeader title={t("title")} lead={t("lead")} />
      <form
        method="get"
        role="search"
        className="grid items-end gap-4 sm:grid-cols-[2fr_1fr_1fr_auto]"
      >
        <Input
          name="q"
          type="search"
          label={t("search.label")}
          defaultValue={q}
          data-testid="church-search"
        />
        <Select
          name="rendez"
          label={t("search.sortLabel")}
          defaultValue={sort}
          options={CHURCH_SORTS.map((s) => ({ value: s, label: t(`search.sorts.${s}`) }))}
        />
        <Select
          name="irany"
          label={t("search.dirLabel")}
          defaultValue={dir}
          options={[
            { value: "asc", label: t("search.asc") },
            { value: "desc", label: t("search.desc") },
          ]}
        />
        <Button type="submit" variant="secondary">
          {t("search.button")}
        </Button>
      </form>
      <p className="m-0 text-fs-2 text-muted" role="status" data-testid="church-count">
        {t("table.count", { count: rows.length })}
      </p>
      <DataTable
        caption={t("table.caption")}
        captionHidden
        testId="church-table"
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("table.empty")}
        columns={[
          {
            key: "name",
            header: t("table.columns.name"),
            rowHeader: true,
            cell: (r) => (
              <Link
                href={`/platform/egyhazak/${r.id}`}
                className="font-semibold text-primary underline"
                data-testid="church-link"
              >
                {r.name}
              </Link>
            ),
          },
          { key: "slug", header: t("table.columns.slug"), cell: (r) => r.slug },
          {
            key: "denomination",
            header: t("table.columns.denomination"),
            cell: (r) => t(`denominations.${r.denomination}`),
          },
          { key: "plan", header: t("table.columns.plan"), cell: (r) => r.websitePlanName },
          {
            key: "tier",
            header: t("table.columns.tier"),
            cell: (r) => r.workspacePlanName ?? t("table.noTier"),
          },
          {
            key: "status",
            header: t("table.columns.status"),
            cell: (r) => (
              <StatusPill status={r.status === "active" ? "success" : "warning"}>
                {t(`status.${r.status}`)}
              </StatusPill>
            ),
          },
        ]}
      />
    </div>
  );
}
