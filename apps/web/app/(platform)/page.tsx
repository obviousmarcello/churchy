import type { Metadata } from "next";
import { ArrowRightIcon, ButtonLink, Disclosure } from "@churchy/ui";
import {
  HeroBuilder,
  LandingBuilderProvider,
} from "@/components/platform/public-builder/landing-builder";
import { LandingPrivacy, LandingStart } from "@/components/platform/public-builder/landing-start";
import { getT } from "@/i18n/server";
import { demoModeEnabled } from "@/lib/demo/flag";
import { demoSiteBase } from "@/lib/site-base";
import { demoDirectory } from "@/server/data-adapters";
import { publicBuilderRuntime } from "@/server/site-builder-public";
import { draftTtlHours } from "@/server/site-builder/pipeline";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("public.landing");
  return { title: { absolute: t("metaTitle") }, description: t("metaDescription") };
}

const STEP_KEYS = ["paste", "build", "team"] as const;
const AREA_KEYS = ["site", "workspace", "hr", "diocese"] as const;
const FAQ_KEYS = ["hosting", "gdpr", "sensitive", "import"] as const;
const KNOWN_EXAMPLES = ["szent-tivadar", "dunaligeti-reformatus", "dunaligeti-baptista"] as const;

const WRAP = "mx-auto w-full max-w-(--content-max) px-(--gutter)";
const SECTION = `${WRAP} py-16 lg:py-24`;
/** Section heading column beside the content from 64rem: the heading never floats over a grid. */
const SPLIT = "grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16";
const H2 =
  "m-0 text-balance text-[1.75rem] leading-tight font-semibold tracking-[-0.015em] lg:text-[2rem]";
const LEAD = "mt-3 mb-0 max-w-[48ch] text-fs-3 text-muted";

/**
 * The Churchy platform landing page (`/`, platform host): a church pastes the address of its
 * current website and starts the real import, watching it assemble a draft of the new site beside
 * the form; below it how it works, what the platform covers, the demo churches' sites and the data
 * questions a parish asks first. Product world: the category standard, played straight
 * (.scratch/redesign/spec.md). The page has no demo bar: the demo menu is the tiny *Demo* link in
 * its footer.
 */
export default async function LandingPage() {
  const [t, nav] = await Promise.all([getT("public.landing"), getT("public.landing.nav")]);
  const demo = demoModeEnabled();
  // The paste-URL box starts a real build for anyone when the public builder is on (live, or the
  // fixture in demo mode); otherwise the landing only offers the sign-in.
  const publicBuilder = publicBuilderRuntime();
  const examples = demo
    ? demoDirectory().contexts.flatMap((c) =>
        // Only the churches with a demo website: a Munkatér-only church has none of its own.
        c.kind === "tenant" && c.slug !== undefined && KNOWN_EXAMPLES.some((k) => k === c.slug)
          ? [{ name: c.name, slug: c.slug }]
          : [],
      )
    : [];
  const kindOf = (slug: string) => {
    const known = KNOWN_EXAMPLES.find((k) => k === slug);
    return known ? t(`examples.kinds.${known}`) : t("examples.kindFallback");
  };

  return (
    <>
      <section aria-labelledby="landing-title" className="border-b border-border">
        <LandingBuilderProvider>
          <div
            className={`${WRAP} grid items-center gap-12 py-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-16 lg:py-20`}
          >
            <div className="grid gap-6">
              <h1
                id="landing-title"
                className="m-0 max-w-[16ch] text-[clamp(2.375rem,1.6rem+3vw,3.75rem)] leading-[1.05] font-bold tracking-[-0.025em] text-balance"
              >
                {t("hero.title")}
              </h1>
              <p className="m-0 max-w-[52ch] text-fs-4 text-muted">{t("hero.lead")}</p>
              {publicBuilder ? (
                <LandingStart />
              ) : (
                <p className="m-0">
                  <ButtonLink href="/belepes" size="lg">
                    {nav("login")}
                  </ButtonLink>
                </p>
              )}
            </div>
            <div className="lg:pt-2">
              <HeroBuilder />
            </div>
          </div>
        </LandingBuilderProvider>
        {publicBuilder ? (
          <div className={`${WRAP} pb-12 lg:pb-16`}>
            <LandingPrivacy
              pages={publicBuilder.config.maxPages}
              hours={draftTtlHours()}
              demo={demo}
            />
          </div>
        ) : null}
      </section>

      <section id="hogyan" aria-labelledby="how-title" className={`${SECTION} scroll-mt-20`}>
        <h2 id="how-title" className={H2}>
          {t("how.title")}
        </h2>
        <ol className="mt-10 grid list-none gap-x-10 gap-y-8 p-0 md:grid-cols-3">
          {STEP_KEYS.map((key, i) => (
            <li
              key={key}
              data-step={key}
              className="grid content-start gap-2 border-t-2 border-text pt-5"
            >
              <span className="text-fs-2 font-semibold text-primary tabular-nums">{i + 1}.</span>
              <h3 className="m-0 text-fs-4 font-semibold">{t(`how.steps.${key}.title`)}</h3>
              <p className="m-0 max-w-[40ch] text-fs-3 text-muted">{t(`how.steps.${key}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section
        id="funkciok"
        aria-labelledby="features-title"
        className="scroll-mt-20 border-y border-border bg-surface-app"
      >
        <div className={`${SECTION} ${SPLIT}`}>
          <div>
            <h2 id="features-title" className={H2}>
              {t("features.title")}
            </h2>
            <p className={LEAD}>{t("features.lead")}</p>
          </div>
          <dl className="m-0 grid sm:grid-cols-2 sm:gap-x-10">
            {AREA_KEYS.map((key) => (
              <div key={key} className="grid content-start gap-1.5 border-t border-border py-5">
                <dt className="text-fs-4 font-semibold">{t(`features.${key}.title`)}</dt>
                <dd className="m-0 text-fs-3 text-muted">{t(`features.${key}.text`)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {examples.length > 0 ? (
        <section id="peldak" aria-labelledby="examples-title" className="scroll-mt-20">
          <div className={`${SECTION} ${SPLIT}`}>
            <div>
              <h2 id="examples-title" className={H2}>
                {t("examples.title")}
              </h2>
              <p className={LEAD}>{t("examples.lead")}</p>
            </div>
            <ul className="m-0 grid list-none p-0" data-testid="landing-examples">
              {examples.map(({ name, slug }) => (
                <li
                  key={slug}
                  className="border-t border-border last:border-b"
                  data-testid="landing-example"
                >
                  <a
                    href={demoSiteBase(slug)}
                    className="group grid min-h-11 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 py-4 text-text no-underline"
                  >
                    <span className="text-fs-4 font-semibold group-hover:underline group-hover:underline-offset-4">
                      {name}
                    </span>
                    <span className="row-span-2 inline-flex items-center gap-1.5 text-fs-3 font-semibold text-primary">
                      {t("examples.open")}
                      <ArrowRightIcon size="sm" />
                    </span>
                    <span className="text-fs-2 text-muted">{kindOf(slug)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <section
        id="kerdesek"
        aria-labelledby="faq-title"
        className="scroll-mt-20 border-t border-border bg-surface-app"
      >
        <div className={`${SECTION} ${SPLIT}`}>
          <div>
            <h2 id="faq-title" className={H2}>
              {t("faq.title")}
            </h2>
            <p className={LEAD}>{t("faq.lead")}</p>
          </div>
          <ul className="m-0 grid list-none border-b border-border p-0">
            {FAQ_KEYS.map((key) => (
              <li key={key} className="border-t border-border">
                <Disclosure variant="plain" summary={t(`faq.items.${key}.q`)}>
                  <p className="m-0 max-w-[62ch] text-muted">{t(`faq.items.${key}.a`)}</p>
                </Disclosure>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
