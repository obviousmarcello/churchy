import Link from "next/link";
import { Alert, AdminScope, Container, FormattedDate, FormattedTime, PageShell } from "@churchy/ui";
import { PlatformFooter } from "@/components/platform/platform-footer";
import { PlatformHeader } from "@/components/platform/platform-header";
import { AnswerForm } from "@/components/valasz/answer-form";
import { getT } from "@/i18n/server";
import { inspectOneTap } from "@/server/one-tap";
import { getRequestNow } from "@/server/clock";
import { getRequestRepositories } from "@/server/repositories";
import { answerDutyByLink } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("public.rotaAnswer"), getT("common")]);
  return {
    title: `${t("titleAccept")} · ${common("appName")}`,
    // The address carries a bearer token: never indexed, never sent on as a referrer.
    robots: { index: false, follow: false },
    referrer: "no-referrer" as const,
  };
}

/**
 * One-tap answer to a duty request (D-67 AC2, SDD §24.4): the link in the request and reminder
 * emails. Opening it only shows what is being answered and a confirm button — a GET never answers,
 * so mail scanners and link previews cannot act for the person. No sign-in and no cookie of its own:
 * the signed, single-use, 14-day token is the authorisation (`server/one-tap.ts`).
 */
export default async function OneTapPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [t, common, repos, now] = await Promise.all([
    getT("public.rotaAnswer"),
    getT("common"),
    getRequestRepositories(),
    getRequestNow(),
  ]);
  const view = await inspectOneTap(repos, token, now);
  const ready = view.status === "ready" ? view : null;

  return (
    <AdminScope data-scheme="auto" className="min-h-dvh bg-surface">
      <PageShell
        skipLinkLabel={common("skipToContent")}
        header={<PlatformHeader />}
        footer={<PlatformFooter />}
      >
        <Container className="grid max-w-xl gap-6 py-10 lg:py-14">
          {ready === null ? (
            <>
              <Alert tone="warning" data-testid="one-tap-problem">
                {t(view.status === "ready" ? "invalid" : view.status)}
              </Alert>
              <p className="m-0">
                <Link href="/munkater" className="font-semibold underline">
                  {t("openApp")}
                </Link>
              </p>
            </>
          ) : (
            <>
              <header className="grid gap-2">
                <h1 className="m-0 text-fs-6 leading-tight font-bold">
                  {ready.action === "accept" ? t("titleAccept") : t("titleDecline")}
                </h1>
                <p className="m-0 text-fs-4 text-muted">
                  {ready.action === "accept" ? t("leadAccept") : t("leadDecline")}
                </p>
              </header>
              <dl
                className="m-0 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2"
                data-testid="one-tap-facts"
              >
                <dt className="text-muted">{t("when")}</dt>
                <dd className="m-0 font-semibold">
                  <FormattedDate value={ready.startsAt} />, <FormattedTime value={ready.startsAt} />
                </dd>
                {ready.teamName !== null ? (
                  <>
                    <dt className="text-muted">{t("team")}</dt>
                    <dd className="m-0 font-semibold">{ready.teamName}</dd>
                  </>
                ) : null}
                {ready.positionName !== null ? (
                  <>
                    <dt className="text-muted">{t("position")}</dt>
                    <dd className="m-0 font-semibold">{ready.positionName}</dd>
                  </>
                ) : null}
              </dl>
              <AnswerForm action={answerDutyByLink.bind(null, token)} kind={ready.action} />
            </>
          )}
        </Container>
      </PageShell>
    </AdminScope>
  );
}
