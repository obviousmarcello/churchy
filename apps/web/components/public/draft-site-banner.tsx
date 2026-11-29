import { Alert } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { getDraftSite } from "@/server/draft-site";
import { draftReviewHref } from "@/server/site-base";

/**
 * The notice on every page of a generated demo website (site builder): it was made automatically
 * from a third-party website, is not official and disappears within a day. Links back to the draft
 * review page (the base path without `/weboldal`) and names the source host as plain text. Renders
 * nothing outside a generated site.
 */
export async function DraftSiteBanner() {
  const [review, draft] = await Promise.all([draftReviewHref(), getDraftSite()]);
  if (review === null) return null;
  const t = await getT("public.siteBuilder.draftSite");
  const host = draft?.content.sourceHost ?? null;
  return (
    <section aria-label={t("bannerLabel")} data-testid="draft-site-banner">
      <Alert
        tone="info"
        variant="banner"
        action={
          <a href={review} className="font-semibold text-primary underline">
            {t("reviewLink")}
          </a>
        }
      >
        <p>{t("banner")}</p>
        {host ? <p className="text-fs-2 text-muted">{t("source", { host })}</p> : null}
      </Alert>
    </section>
  );
}
