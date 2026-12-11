import { ButtonLink } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { getMemberEnv } from "@/server/workspace";
import { requireWorkspaceModule } from "@/server/workspace-nav";
import { FeedPanel } from "./feed-panel";

export async function generateMetadata() {
  const [t, common] = await Promise.all([getT("munkater.eventInvites.feed"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * *Naptár-előfizetés* (D-59 AC3): the person's own iCal feed. The link is shown once when it is made
 * or regenerated; only its hash is stored, so a lost link means making a new one (the old one stops
 * working at once).
 */
export default async function EventFeedPage() {
  await requireWorkspaceModule("ws.calendar");
  const [env, t] = await Promise.all([getMemberEnv(), getT("munkater.eventInvites.feed")]);
  const feed = await env.repos.events.getFeed(env.ctx);
  return (
    <div className="flex max-w-2xl flex-col gap-5" data-testid="event-feed">
      <header className="flex flex-col gap-2">
        <ButtonLink href="/munkater/naptar" variant="outline" size="sm" className="self-start">
          {t("back")}
        </ButtonLink>
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
          {t("title")}
        </h1>
        <p className="m-0 text-muted">{t("lead")}</p>
      </header>
      <FeedPanel initiallyOn={feed !== null} initialHideDetails={feed?.hideDetails ?? false} />
    </div>
  );
}
