import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatAddress, formatDateLong, formatPhone, formatTime } from "@churchy/hu";
import { ButtonLink, FormattedDate, Alert, Badge } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { draftSiteBase } from "@/lib/site-base";
import { publicBuilderRuntime } from "@/server/site-builder-public";
import { hashDraftToken, isDraftToken } from "@/server/site-builder/public/token";
import type { SiteDraft } from "@/server/site-builder/draft-schema";

export const dynamic = "force-dynamic";

/** Never indexed or cached, and no Referer: the token is the URL (next.config.ts adds the same as headers). */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("public.siteBuilder.preview");
  return {
    title: t("metaTitle"),
    robots: { index: false, follow: false, noarchive: true },
    referrer: "no-referrer",
  };
}

/** Only http(s) links from the crawl are rendered as links; anything else stays text. */
const safeHref = (url: string): string | null => {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
};

async function Source({ url }: { url: string }) {
  const t = await getT("public.siteBuilder.preview");
  const href = safeHref(url);
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      referrerPolicy="no-referrer"
      className="text-primary underline"
    >
      {t("sourceLink")}
    </a>
  ) : null;
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="grid gap-4 border-t border-border pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:gap-10"
      data-testid={`preview-${id}`}
    >
      <h2 id={`${id}-title`} className="m-0 text-fs-5 font-semibold">
        {title}
      </h2>
      <div className="grid content-start gap-3">{children}</div>
    </section>
  );
}

/**
 * Read-only preview of an anonymous draft at its secret URL (`/piszkozat/<token>`): facts, pages,
 * news, images as source-linked candidates (never fetched or shown, so there is no hotlinking),
 * warnings, and the way into the generated demo website. Expires with the draft; a wrong or expired token is a 404.
 */
export default async function DraftPreviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isDraftToken(token)) notFound();
  const runtime = publicBuilderRuntime();
  if (!runtime) notFound();
  const draft: SiteDraft | null = await runtime.store.getByTokenHash(hashDraftToken(token));
  if (!draft) notFound();

  const [t, review] = await Promise.all([
    getT("public.siteBuilder.preview"),
    getT("platform.siteBuilder.review"),
  ]);
  const c = draft.church;
  const expires = new Date(draft.meta.expiresAt);
  const locationName = (id: string) => draft.locations.find((l) => l.id === id)?.name ?? id;
  const fact = (label: string, value: string | null) => (
    <div className="grid gap-0.5">
      <dt className="text-fs-2 text-muted">{label}</dt>
      <dd className="m-0 text-fs-3">{value ?? t("none")}</dd>
    </div>
  );
  const included = <T extends { include: boolean }>(items: readonly T[]) =>
    items.filter((i) => i.include);

  return (
    <div className="mx-auto grid w-full max-w-(--content-max) gap-10 px-(--gutter) py-12 lg:py-16">
      <header className="grid gap-3">
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em] text-balance lg:text-[2.5rem]">
          {t("title")}
        </h1>
        <p className="m-0 max-w-[60ch] text-fs-4 text-muted">{t("lead")}</p>
        <p className="m-0 text-fs-3 text-muted" data-testid="preview-expires">
          {t("expires", { when: `${formatDateLong(expires)} ${formatTime(expires)}` })}
        </p>
        <p className="m-0 text-fs-3 text-muted">{t("privateNote")}</p>
      </header>

      <section
        aria-labelledby="cta-title"
        className="grid gap-3 rounded-card border border-border bg-surface-raised p-6 shadow-card sm:p-8"
        data-testid="preview-cta"
      >
        <h2 id="cta-title" className="m-0 text-fs-6 font-semibold tracking-[-0.01em]">
          {t("cta.title")}
        </h2>
        <p className="m-0 max-w-[60ch] text-fs-3 text-muted">{t("cta.text")}</p>
        <p className="m-0 flex flex-wrap gap-3">
          {/* The generated demo website of this draft (no account, no database: SDD ADR-21 note). */}
          <ButtonLink href={draftSiteBase(token)} size="lg" data-testid="preview-site-link">
            {t("cta.button")}
          </ButtonLink>
          <ButtonLink href="/" variant="outline" size="lg">
            {t("back")}
          </ButtonLink>
        </p>
        <p className="m-0 text-fs-2 text-muted" data-testid="preview-keep-note">
          {t("cta.keepNote")}
        </p>
      </section>

      <Section id="church" title={t("sections.church")}>
        <dl className="m-0 grid gap-3 sm:grid-cols-2">
          {fact(t("facts.name"), c.name.value)}
          {fact(t("facts.denomination"), review(`denominations.${c.denomination.value}`))}
          {fact(t("facts.tagline"), c.tagline)}
          {fact(t("facts.welcome"), c.welcome)}
          {fact(t("facts.email"), draft.contact.email)}
          {fact(t("facts.phone"), draft.contact.phone ? formatPhone(draft.contact.phone) : null)}
          {fact(
            t("facts.address"),
            draft.contact.address ? formatAddress(draft.contact.address) : null,
          )}
        </dl>
        <p className="m-0 text-fs-2 text-muted">{t("usage", { pages: draft.meta.usage.pages })}</p>
      </Section>

      <Section id="serviceTimes" title={t("sections.serviceTimes")}>
        {included(draft.serviceTimes).length === 0 ? (
          <p className="m-0 text-muted">{t("none")}</p>
        ) : null}
        <ul className="m-0 grid list-none gap-2 p-0">
          {included(draft.serviceTimes).map((s) => (
            <li key={s.id} className="text-fs-3">
              {review(`weekdays.${s.weekday as 1 | 2 | 3 | 4 | 5 | 6 | 7}`)} {s.time} · {s.label}
              {s.location ? ` · ${locationName(s.location)}` : ""} · <Source url={s.sourceUrl} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="locations" title={t("sections.locations")}>
        {included(draft.locations).length === 0 ? (
          <p className="m-0 text-muted">{t("none")}</p>
        ) : null}
        <ul className="m-0 grid list-none gap-2 p-0">
          {included(draft.locations).map((l) => (
            <li key={l.id} className="text-fs-3">
              {l.name} · {l.address ? formatAddress(l.address) : t("none")} ·{" "}
              <Source url={l.sourceUrl} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="pages" title={t("sections.pages")}>
        <ul className="m-0 grid list-none gap-2 p-0">
          {included(draft.pages).map((p) => (
            <li key={p.id} className="text-fs-3">
              <strong>{p.title}</strong> · {t("blocks", { count: p.blocks.length })} ·{" "}
              <Source url={p.sourceUrl} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="posts" title={t("sections.posts")}>
        {included(draft.posts).length === 0 ? <p className="m-0 text-muted">{t("none")}</p> : null}
        <ul className="m-0 grid list-none gap-3 p-0">
          {included(draft.posts).map((p) => (
            <li key={p.id} className="grid gap-1 text-fs-3">
              <strong>{p.title}</strong>
              {p.lead ? <span className="text-muted">{p.lead}</span> : null}
              <span>
                {p.publishedAt ? <FormattedDate value={p.publishedAt.slice(0, 10)} /> : null}{" "}
                <Source url={p.sourceUrl} />
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="images" title={t("sections.images")}>
        <p className="m-0 text-fs-2 text-muted">{t("imageNote")}</p>
        <ul className="m-0 grid list-none gap-2 p-0" data-testid="preview-image-list">
          {draft.images.map((img) => (
            <li key={img.id} className="flex items-center gap-3 text-fs-3">
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-control bg-surface-sunken text-fs-1 text-muted"
              >
                {t("imagePlaceholder")}
              </span>
              <span className="min-w-0 break-words">
                {img.alt || review(`imageRoles.${img.role}`)} · <Source url={img.sourceUrl} />
                {img.mayShowPeople ? (
                  <>
                    {" "}
                    · <Badge>{t("imagePeople")}</Badge>
                  </>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      {draft.warnings.length > 0 ? (
        <Section id="warnings" title={t("sections.warnings")}>
          <ul className="m-0 grid list-none gap-2 p-0">
            {draft.warnings.map((w, i) => (
              <li key={`${w.code}-${i}`}>
                <Alert tone="warning">
                  <p>{review(`warnings.${w.code}`, { url: w.url ?? "", count: w.count ?? 0 })}</p>
                </Alert>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
