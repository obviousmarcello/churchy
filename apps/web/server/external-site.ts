import { redirect } from "next/navigation";
import type { FormState } from "@/lib/admin/content-form";
import { getT } from "@/i18n/server";
import { adminData } from "@/server/content-admin";
import { getRequestEntitlements } from "@/server/entitlements";
import type { AuthorizedScope } from "@/server/policy";
import { blockedHostsFor, parseExternalSiteUrl } from "@/lib/public-site-redirect";
import { getRequestRepositories } from "@/server/repositories";

/**
 * The church's own website address (`siteConfig.externalSiteUrl`, Munkatér-only plan): where its
 * public hosts redirect to, and the data of the *Saját weboldal és belépés* settings page.
 */

export const EXTERNAL_SITE_FIELD = "externalSiteUrl";

export interface ExternalSiteView {
  readonly slug: string;
  readonly url: string | null;
  /** The plan has a public site on Churchy (the address is only used when it has not). */
  readonly publicSite: boolean;
}

export async function getExternalSiteView(): Promise<ExternalSiteView | null> {
  const [{ ctx, repos }, ent] = await Promise.all([adminData(), getRequestEntitlements()]);
  const tenant = await repos.tenants.current(ctx);
  if (tenant === null) return null;
  return {
    slug: tenant.slug,
    url: tenant.siteConfig.externalSiteUrl ?? null,
    publicSite: ent.publicSite,
  };
}

/** Saves (or clears) the address; the Hungarian message is per field. */
export async function saveExternalSite(
  scope: AuthorizedScope<"site.domain.manage">,
  form: FormData,
): Promise<FormState> {
  const raw = form.get(EXTERNAL_SITE_FIELD);
  const typed = typeof raw === "string" ? raw : "";
  const repos = await getRequestRepositories();
  const tenant = await repos.tenants.current(scope.ctx);
  const domains = tenant === null ? [] : await repos.tenants.listDomains(scope.ctx);
  const parsed = parseExternalSiteUrl(
    typed,
    blockedHostsFor({
      slug: tenant?.slug ?? "",
      customDomains: domains.map((d) => d.hostname),
      publicBaseDomain: process.env["PUBLIC_BASE_DOMAIN"],
      appBaseDomain: process.env["APP_BASE_DOMAIN"],
    }),
  );
  if (!parsed.ok) {
    const t = await getT("admin.externalSite");
    return {
      status: "invalid",
      errors: {
        [EXTERNAL_SITE_FIELD]: parsed.reason === "own-host" ? t("ownHost") : t("invalid"),
      },
      values: { [EXTERNAL_SITE_FIELD]: typed },
    };
  }
  if (tenant === null) {
    const t = await getT("admin.content.errors");
    return { status: "invalid", errors: { _form: t("notFound") }, values: {} };
  }
  const { externalSiteUrl: _previous, ...rest } = tenant.siteConfig;
  await repos.tenants.updateSiteConfig(
    scope.ctx,
    parsed.url === null ? rest : { ...rest, externalSiteUrl: parsed.url },
  );
  console.info(
    JSON.stringify({
      type: "audit.externalSite.changed",
      tenantId: scope.context.tenantId ?? null,
      set: parsed.url !== null,
    }),
  );
  redirect("/munkater/beallitasok/sajat-weboldal?mentve=1");
}
