import type { Metadata } from "next";
import { ButtonLink } from "@churchy/ui";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("public.siteBuilder.info");
  return { title: t("metaTitle"), description: t("intro") };
}

const WHAT_KEYS = ["agent", "public", "slow", "scope", "nothing"] as const;

/**
 * Describes the Churchy site-builder crawler (ChurchySiteBuilder) and how to block it with
 * robots.txt: the opt-out page for site owners. Static, cookie-free, no e-mail address on purpose.
 */
export default async function SiteBuilderInfoPage() {
  const t = await getT("public.siteBuilder.info");
  return (
    <div className="mx-auto grid w-full max-w-[72ch] gap-8 px-(--gutter) py-12">
      <h1 className="m-0 text-balance text-[2rem] font-semibold text-primary">{t("title")}</h1>
      <p className="m-0 text-fs-4 text-muted">{t("intro")}</p>
      <section aria-labelledby="what-title" className="grid gap-3">
        <h2 id="what-title" className="m-0 text-section-title font-semibold text-primary">
          {t("whatTitle")}
        </h2>
        <ul className="m-0 grid gap-2 pl-5 text-fs-3">
          {WHAT_KEYS.map((key) => (
            <li key={key}>{t(`what.${key}`)}</li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="block-title" className="grid gap-3">
        <h2 id="block-title" className="m-0 text-section-title font-semibold text-primary">
          {t("blockTitle")}
        </h2>
        <p className="m-0 text-fs-3">{t("block")}</p>
        <pre className="m-0 overflow-x-auto rounded-control bg-surface-sunken p-4 text-fs-3">
          <code>{"User-agent: ChurchySiteBuilder\nDisallow: /"}</code>
        </pre>
        <p className="m-0 text-fs-3 text-muted">{t("blockNote")}</p>
      </section>
      <section aria-labelledby="own-title" className="grid gap-3">
        <h2 id="own-title" className="m-0 text-section-title font-semibold text-primary">
          {t("ownershipTitle")}
        </h2>
        <p className="m-0 text-fs-3">{t("ownership")}</p>
      </section>
      <p className="m-0">
        <ButtonLink href="/" variant="secondary">
          {t("back")}
        </ButtonLink>
      </p>
    </div>
  );
}
