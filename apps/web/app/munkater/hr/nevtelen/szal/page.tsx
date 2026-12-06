import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Alert, Badge, FormattedDate, FormattedDateTime } from "@churchy/ui";
import { AnonymousReplyForm, PostButton } from "@/components/hr/anonymous-forms";
import { getT } from "@/i18n/server";
import { ANONYMOUS_THREAD_COOKIE, unpackCredentials } from "@/server/hr-anonymous";
import { closeAnonymousThread, replyAnonymousThread } from "@/server/hr-anonymous-actions";
import { moduleOnFor } from "@/server/modules";
import { getRequestRepositories } from "@/server/repositories";
import { getMemberEnv } from "@/server/workspace";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.hr.anonymous"), getT("common")]);
  return {
    title: `${t("threadTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * The thread of an anonymous ticket for the holder of its code. Nothing here identifies the
 * person: the page shows the subject the code holder wrote, the handlers' replies (never their
 * internal notes or names) and the code holder's own replies.
 */
export default async function AnonymousThreadPage() {
  const [env, t] = await Promise.all([getMemberEnv(), getT("munkater.hr.anonymous")]);
  const credentials = unpackCredentials((await cookies()).get(ANONYMOUS_THREAD_COOKIE)?.value);
  if (credentials === null) redirect("/munkater/hr/nevtelen");
  const repos = await getRequestRepositories();
  const view = await repos.hr.openWithAnonymousCode(
    env.ctx,
    credentials.reference,
    credentials.code,
  );
  if (view === null || (view.confidential && !(await moduleOnFor("ws.hr.confidential")))) {
    redirect("/munkater/hr/nevtelen");
  }
  return (
    <div className="flex max-w-3xl flex-col gap-6" data-testid="anonymous-thread">
      <header className="flex flex-col gap-2">
        <p className="text-fs-3 text-muted tabular-nums" data-testid="ticket-reference">
          {view.reference}
        </p>
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
          {view.subject}
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-muted">
          <Badge tone="neutral">{t("anonymousBadge")}</Badge>
          {view.handedOver ? <Badge tone="info">{t("handedOver")}</Badge> : null}
          <span>
            {t("sent")} <FormattedDate format="long" value={view.createdAt} />
          </span>
        </div>
      </header>

      <section aria-labelledby="anon-thread" className="flex flex-col gap-3">
        <h2 id="anon-thread" className="text-fs-5 font-semibold">
          {t("thread")}
        </h2>
        {view.messages.length === 0 ? <p className="text-muted">{t("noMessages")}</p> : null}
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {view.messages.map((m) => (
            <li
              key={m.id}
              className="border-t border-border pt-3"
              data-testid="message"
              data-from={m.fromRequester ? "you" : "handler"}
            >
              <p className="flex flex-wrap items-center gap-2 text-muted">
                <strong className="text-text">{m.fromRequester ? t("you") : t("handler")}</strong>
                <FormattedDateTime value={m.createdAt} />
              </p>
              <p className="whitespace-pre-line">{m.body}</p>
            </li>
          ))}
        </ul>
        {view.handedOver ? (
          <Alert tone="info" title={t("handedOver")}>
            <p>{t("handedOverBody")}</p>
          </Alert>
        ) : (
          <AnonymousReplyForm action={replyAnonymousThread} />
        )}
      </section>

      <PostButton action={closeAnonymousThread} testId="anonymous-leave">
        {t("leave")}
      </PostButton>
    </div>
  );
}
