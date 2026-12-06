import Link from "next/link";
import type { ReactNode } from "react";
import {
  Alert,
  ArrowRightIcon,
  Badge,
  ButtonLink,
  FormattedDate,
  FormattedTime,
} from "@churchy/ui";
import { AssignmentButtons } from "@/components/workspace/assignment-buttons";
import { EntryItem } from "@/components/workspace/entry-item";
import { getEntryLabels } from "@/components/workspace/entry-labels";
import { getT } from "@/i18n/server";
import { creatableVisibilities } from "@/lib/workspace/event-access";
import { getMemberEnv } from "@/server/workspace";
import { DailyPsalm } from "@/components/music/daily-psalm";
import { getWorkspaceSections, isWorkspaceModuleOn } from "@/server/workspace-nav";
import { getAdminSections } from "@/server/admin";
import { loadDashboard } from "@/server/admin-dashboard";
import type { DashboardWarning } from "@/lib/admin/warnings";
import { loadToday } from "@/server/workspace-today";
import { respondToAssignment } from "@/server/workspace-actions";
import { requestRotaSwap, respondToRotaDuty } from "@/server/rota-actions";
import { SwapButton } from "@/components/worship/assignment-tools";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.home"), getT("common")]);
  return { title: `${t("title")} · ${common("appName")}`, robots: { index: false, follow: false } };
}

function Block({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      data-testid={`today-${id}`}
      className="border-t border-border pt-4"
    >
      <h2 id={`${id}-heading`} className="m-0 flex items-center gap-2 text-fs-4 font-semibold">
        {title}
        {count !== undefined ? (
          <span className="rounded-(--radius-badge) bg-surface-sunken px-1.5 text-fs-2 font-semibold text-muted tabular-nums">
            {count}
          </span>
        ) : null}
      </h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

/** Where each website warning is fixed (same targets as the website overview, `/munkater/weboldal`). */
const WARNING_ACTION: Record<DashboardWarning["kind"], string> = {
  announcement: "/munkater/weboldal/hirdetesek/uj",
  holidays: "/munkater/weboldal/rend/kivetel",
  onboarding: "/munkater/weboldal/megjelenes",
  requests: "/munkater/weboldal/kerelmek",
};

function greetingKey(now: Date): "morning" | "day" | "evening" {
  const hour = Number(
    new Intl.DateTimeFormat("hu-HU", {
      timeZone: "Europe/Budapest",
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  return hour < 10 ? "morning" : hour < 18 ? "day" : "evening";
}

/**
 * *Ma* (D-53, SDD §20.3): what needs my answer, what is on today and this week, and my open
 * requests. Each block appears only when it has something to show; the quick actions below are
 * the workspace sections the actor may use.
 */
export default async function WorkspaceTodayPage() {
  const [env, t, dash, labels, sections, adminSections, psalmOn] = await Promise.all([
    getMemberEnv(),
    getT("munkater.home"),
    getT("admin.dashboard"),
    getEntryLabels(),
    getWorkspaceSections(),
    getAdminSections(),
    isWorkspaceModuleOn("ws.music.scripture.daily-psalm"),
  ]);
  // Editors also see what the website needs (the warnings of the website overview, `/munkater/weboldal`).
  const [data, website] = await Promise.all([
    loadToday(env),
    adminSections.length > 0 ? loadDashboard() : Promise.resolve(null),
  ]);
  const ids = new Set(sections.map((s) => s.id));
  const canCreate = creatableVisibilities(env.actor, env.tenantId, null).length > 0;
  const greeting = t(`greeting.${greetingKey(env.now)}`);

  return (
    <div className="grid gap-8" data-testid="workspace-today">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
            {data.givenName === null
              ? greeting
              : t("greetingName", { greeting, name: data.givenName })}
          </h1>
          <p className="mt-1 mb-0 text-fs-4 text-muted">
            <FormattedDate value={env.today} format="long" />
          </p>
        </div>
        <nav
          aria-label={t("quick.title")}
          className="flex flex-wrap gap-2"
          data-testid="quick-actions"
        >
          {ids.has("rooms") ? (
            <ButtonLink href="/munkater/foglalas" variant="outline" size="sm">
              {t("quick.room")}
            </ButtonLink>
          ) : null}
          {ids.has("hr") ? (
            <ButtonLink href="/munkater/hr" variant="outline" size="sm">
              {t("quick.request")}
            </ButtonLink>
          ) : null}
          {ids.has("calendar") && canCreate ? (
            <ButtonLink href="/munkater/naptar/uj" variant="outline" size="sm">
              {t("quick.event")}
            </ButtonLink>
          ) : null}
        </nav>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
        <div className="grid content-start gap-8">
          {data.tier ? (
            <Alert
              tone={data.tier.level === "full" ? "danger" : "warning"}
              title={t(`tier.${data.tier.level === "full" ? "fullTitle" : "warningTitle"}`)}
            >
              <p>{t("tier.body", { used: data.tier.used, cap: data.tier.cap })}</p>
            </Alert>
          ) : null}

          {data.approvals.length > 0 ? (
            <Block id="approvals" title={t("approvals.title")} count={data.approvals.length}>
              <ul className="flex flex-col divide-y divide-border">
                {data.approvals.map((a) => (
                  <li
                    key={`${a.kind}-${a.id}`}
                    className="flex min-h-11 flex-wrap items-center gap-2 py-2"
                  >
                    {a.kind === "booking" ? (
                      <>
                        <span className="font-semibold">{a.title}</span>
                        <span className="text-muted">
                          {a.room} · <FormattedDate value={a.startsAt} format="short" />{" "}
                          <FormattedTime value={a.startsAt} />
                        </span>
                        <ButtonLink
                          href="/munkater/foglalas"
                          size="sm"
                          variant="outline"
                          className="ml-auto"
                        >
                          {t("approvals.open")}
                        </ButtonLink>
                      </>
                    ) : a.kind === "plan" ? (
                      <>
                        <span className="font-semibold">{a.title}</span>
                        <Badge tone="warning">{labels.planStatus.in_review}</Badge>
                        <ButtonLink
                          href={`/munkater/liturgia/${a.id}`}
                          size="sm"
                          variant="outline"
                          className="ml-auto"
                        >
                          {t("approvals.open")}
                        </ButtonLink>
                      </>
                    ) : (
                      <>
                        <span className="font-semibold">{a.reference}</span>
                        <span className="text-muted">{t("approvals.hr")}</span>
                        <ButtonLink
                          href="/munkater/hr"
                          size="sm"
                          variant="outline"
                          className="ml-auto"
                        >
                          {t("approvals.open")}
                        </ButtonLink>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}

          {data.todos.length > 0 ? (
            <Block id="todos" title={t("todos.title")} count={data.todos.length}>
              <ul className="flex flex-col divide-y divide-border">
                {data.todos.map((todo) => (
                  <li
                    key={todo.id}
                    className="flex flex-col gap-2 py-3"
                    data-testid="todo-assignment"
                  >
                    <span className="font-semibold">
                      <FormattedDate value={todo.startsAt} format="relative" now={env.now} />{" "}
                      <FormattedTime value={todo.startsAt} /> – {todo.position}
                    </span>
                    <span className="text-muted">{todo.team}</span>
                    <AssignmentButtons
                      id={todo.id}
                      respond={todo.planId === null ? respondToRotaDuty : respondToAssignment}
                    />
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}

          {data.duties.length > 0 ? (
            <Block id="duties" title={t("duties.title")} count={data.duties.length}>
              <ul className="flex flex-col divide-y divide-border">
                {data.duties.map((duty) => (
                  <li
                    key={duty.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
                    data-testid="my-duty"
                  >
                    <span className="font-semibold">
                      <FormattedDate value={duty.startsAt} format="relative" now={env.now} />{" "}
                      <FormattedTime value={duty.startsAt} /> – {duty.position}
                    </span>
                    <span className="text-muted">{duty.team}</span>
                    {duty.status === "swap_requested" ? (
                      <Badge tone="warning">{labels.assignmentStatus.swap_requested}</Badge>
                    ) : (
                      <SwapButton mode="request" action={requestRotaSwap.bind(null, duty.id)} />
                    )}
                  </li>
                ))}
              </ul>
              <Link
                href="/munkater/beosztas"
                className="mt-2 inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
                data-testid="duties-all"
              >
                {t("duties.all")}
              </Link>
            </Block>
          ) : null}

          {data.today.length > 0 ? (
            <Block id="today" title={t("today.title")}>
              <ul className="flex flex-col">
                {data.today.map((entry) => (
                  <EntryItem key={entry.key} entry={entry} labels={labels} />
                ))}
              </ul>
            </Block>
          ) : null}

          {data.week.some((d) => d.entries.length > 0) ? (
            <Block id="week" title={t("week.title")}>
              <div className="flex flex-col gap-3">
                {data.week
                  .filter((d) => d.entries.length > 0)
                  .map((d) => (
                    <div key={d.date}>
                      <h3 className="m-0 text-fs-3 font-semibold">
                        <FormattedDate value={d.date} format="relative" now={env.now} />
                      </h3>
                      <ul>
                        {d.entries.map((entry) => (
                          <EntryItem key={entry.key} entry={entry} labels={labels} />
                        ))}
                      </ul>
                    </div>
                  ))}
              </div>
              <Link
                href="/munkater/naptar"
                className="mt-2 inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
              >
                {t("week.all")}
              </Link>
            </Block>
          ) : null}
        </div>

        <aside className="grid content-start gap-8">
          {website && website.warnings.length > 0 ? (
            <Block id="website" title={dash("warnings.heading")} count={website.warnings.length}>
              <ul className="m-0 grid list-none gap-0 p-0">
                {website.warnings.map((w) => (
                  <li
                    key={w.kind}
                    data-warning={w.kind}
                    className="border-b border-border last:border-b-0"
                  >
                    <Link
                      href={WARNING_ACTION[w.kind]}
                      className="flex min-h-11 items-center justify-between gap-3 py-2 font-medium text-text no-underline hover:underline hover:underline-offset-4"
                    >
                      {dash(`warnings.${w.kind}.title`)}
                      <ArrowRightIcon size="sm" className="text-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}
          {data.requests.length > 0 ? (
            <Block id="requests" title={t("requests.title")} count={data.requests.length}>
              <ul className="flex flex-col divide-y divide-border">
                {data.requests.map((r) => (
                  <li
                    key={`${r.kind}-${r.id}`}
                    className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 py-2"
                  >
                    <span className="font-semibold">{r.label}</span>
                    {r.detail ? <span className="text-muted">{r.detail}</span> : null}
                    <Badge tone="info">
                      {r.kind === "hr"
                        ? t(`requests.hrStatus.${r.status as "uj"}`)
                        : labels.bookingStatus[r.status as "pending"]}
                    </Badge>
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}
          {psalmOn ? <DailyPsalm /> : null}
        </aside>
      </div>
    </div>
  );
}
