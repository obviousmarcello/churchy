import type { Metadata } from "next";
import { ArrowLeftIcon } from "@churchy/ui";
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
    <div className="mx-auto grid w-full max-w-[68ch] gap-10 px-(--gutter) py-12 lg:py-20">
      <header className="grid gap-3">
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em] text-balance">
          {t("title")}
        </h1>
        <p className="m-0 text-fs-4 text-muted">{t("intro")}</p>
      </header>
      <section aria-labelledby="what-title" className="grid gap-3">
        <h2 id="what-title" className="m-0 text-fs-5 font-semibold">
          {t("whatTitle")}
        </h2>
        <ul className="m-0 grid list-disc gap-2 pl-5 text-fs-3 marker:text-muted">
          {WHAT_KEYS.map((key) => (
            <li key={key}>{t(`what.${key}`)}</li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="block-title" className="grid gap-3">
        <h2 id="block-title" className="m-0 text-fs-5 font-semibold">
          {t("blockTitle")}
        </h2>
        <p className="m-0 text-fs-3">{t("block")}</p>
        <pre className="m-0 overflow-x-auto rounded-control border border-border bg-surface-sunken p-4 text-fs-2">
          <code>{"User-agent: ChurchySiteBuilder\nDisallow: /"}</code>
        </pre>
        <p className="m-0 text-fs-3 text-muted">{t("blockNote")}</p>
      </section>
      <section aria-labelledby="own-title" className="grid gap-3">
        <h2 id="own-title" className="m-0 text-fs-5 font-semibold">
          {t("ownershipTitle")}
        </h2>
        <p className="m-0 text-fs-3">{t("ownership")}</p>
      </section>
      <p className="m-0 border-t border-border pt-6">
        <a
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 text-fs-3 font-medium text-muted no-underline hover:text-text hover:underline hover:underline-offset-4"
        >
          <ArrowLeftIcon size="sm" />
          {t("back")}
        </a>
      </p>
    </div>
  );
}
