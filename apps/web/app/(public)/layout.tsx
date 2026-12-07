import type { ReactNode } from "react";
import { DraftSiteBanner } from "@/components/public/draft-site-banner";
import { SiteFooter } from "@/components/public/site-footer";
import { requirePublicSite } from "@/server/public-site-gate";
import { isDraftSite } from "@/server/site-base";

/**
 * Public site layout (D-17): every public page gets the church's footer. Pages render their own
 * `<PageShell>` (skip link, header, main); the footer follows it, and the shell stops claiming the
 * full viewport height so the footer sits at the bottom of short pages instead of below the fold.
 * A generated demo website (site builder) has its notice above the page on every page.
 */
export default async function PublicLayout({ children }: { children: ReactNode }) {
  // A church on the Munkatér-only plan has no public site: its host redirects (proxy), the rest is a 404.
  await requirePublicSite();
  const draft = await isDraftSite();
  return (
    <div
      className={
        draft
          ? "flex min-h-dvh flex-col *:nth-child(2):flex-1 *:nth-child(2):min-h-0"
          : "flex min-h-dvh flex-col *:first:flex-1 *:first:min-h-0"
      }
    >
      {draft ? <DraftSiteBanner /> : null}
      {children}
      <SiteFooter />
    </div>
  );
}
