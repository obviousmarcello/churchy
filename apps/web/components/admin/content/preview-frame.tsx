import type { ReactNode } from "react";
import { themeAttributes } from "@churchy/themes";
import { Badge, ButtonLink } from "@churchy/ui";
import { AdminPage, type Crumb } from "@/components/admin";
import { getT } from "@/i18n/server";
import { getSiteConfig } from "@/server/site-config";

/**
 * Admin preview of a draft (D-20, FR-304): the public page's own template inside the product's
 * preview frame (browser bar, raised shadow, hairline ring). The content is drawn in the church's
 * public theme scope (`data-theme` + the tenant's theme variables), not in the product world, so
 * the editor sees what visitors will see. The route sits under `/munkater/weboldal`, so it is gated by `can()`
 * like every admin screen: visitors never get it.
 */
export async function PreviewFrame({
  title,
  section,
  breadcrumbs,
  editHref,
  children,
}: {
  title: string;
  /** Admin section the preview belongs to (gates it with `can()`); omit when the caller gates it. */
  section?: string;
  breadcrumbs?: readonly Crumb[];
  editHref: string;
  children: ReactNode;
}) {
  const [t, site] = await Promise.all([getT("admin.content.preview"), getSiteConfig()]);
  return (
    <AdminPage
      title={t("heading", { title })}
      {...(section !== undefined ? { section } : {})}
      {...(breadcrumbs !== undefined ? { breadcrumbs } : {})}
      testId="admin-preview"
      actions={
        <ButtonLink href={editHref} variant="outline">
          {t("back")}
        </ButtonLink>
      }
    >
      <p className="m-0 max-w-prose text-muted">{t("body")}</p>
      <figure className="m-0 overflow-hidden rounded-lg bg-surface-raised shadow-raised ring-1 ring-border">
        <figcaption className="flex items-center gap-3 border-b border-border bg-surface-sunken px-4 py-2">
          <span className="min-w-0 flex-1 truncate rounded-sm border border-border bg-surface-raised px-3 py-1 text-fs-2 text-muted">
            {site.name}
          </span>
          <Badge tone="neutral">{t("title")}</Badge>
        </figcaption>
        <div
          {...themeAttributes(site.theme)}
          data-site-miniature=""
          className="bg-surface px-4 py-8 font-body text-text [color-scheme:light] sm:px-10 sm:py-12"
          data-testid="preview-content"
        >
          <article className="mx-auto flex w-full max-w-(--content-max) flex-col gap-8">
            {children}
          </article>
        </div>
      </figure>
    </AdminPage>
  );
}
