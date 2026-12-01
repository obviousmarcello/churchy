import { ButtonLink } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { landingAnchors } from "./landing-anchors";

/**
 * Header of the Churchy platform pages (landing page, sign-in): the product's own chrome, not a
 * church's `SiteHeader`. The wordmark (no symbol: Churchy's chrome carries none), anchors to the landing page's sections (from 768 px) and the
 * *Belépés* button.
 */
export async function PlatformHeader() {
  const t = await getT("public.landing.nav");
  const common = await getT("common");
  const anchors = landingAnchors();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface">
      <div className="mx-auto flex min-h-16 w-full max-w-(--content-max) items-center gap-3 px-(--gutter)">
        <a
          href="/"
          aria-label={t("home")}
          data-testid="platform-brand"
          className="flex min-h-11 items-center text-text no-underline"
        >
          <span className="text-[1.375rem] leading-none font-bold tracking-[-0.02em]">
            {common("appName")}
          </span>
        </a>
        <nav aria-label={t("label")} className="ml-auto hidden md:block">
          <ul className="flex items-center gap-1">
            {anchors.map(({ id, href }) => (
              <li key={id}>
                <a
                  href={href}
                  className="inline-flex min-h-11 items-center rounded-control px-3 text-fs-3 font-medium text-muted no-underline transition-colors duration-(--dur-2) hover:bg-hover hover:text-text"
                >
                  {t(id)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto md:ml-2">
          <ButtonLink href="/belepes" variant="outline" size="sm" data-testid="platform-login">
            {t("login")}
          </ButtonLink>
        </div>
      </div>
    </header>
  );
}
