import { Alert } from "@churchy/ui";
import { AdminPage } from "@/components/admin";
import { SnippetCopy } from "@/components/admin/snippet-copy";
import { EntityForm } from "@/components/admin/content/entity-form";
import { SavedNotice } from "@/components/admin/content/list-parts";
import { getT } from "@/i18n/server";
import {
  DEFAULT_APP_BASE_DOMAIN,
  loginButtonSnippet,
  loginLinkSnippet,
  loginUrl,
} from "@/lib/login-link";
import { mayOpen } from "@/server/content-admin";
import { EXTERNAL_SITE_FIELD, getExternalSiteView } from "@/server/external-site";
import { saveExternalSiteAction } from "@/server/external-site-actions";

export async function generateMetadata() {
  const [nav, common] = await Promise.all([getT("common.nav"), getT("common")]);
  return {
    title: `${nav("sections.externalSite")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * *Saját weboldal és belépés*: the address of the church's own website (the public hosts redirect
 * there on the Munkatér-only plan) and the Munkatér sign-in link with snippets for that website:
 * a plain link and an inline-styled button, no script and no tracking.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [nav, t, query] = await Promise.all([
    getT("common.nav"),
    getT("admin.externalSite"),
    searchParams,
  ]);
  const title = nav("sections.externalSite");
  if (!(await mayOpen("externalSite"))) return <AdminPage title={title} section="externalSite" />;
  const view = await getExternalSiteView();
  if (view === null) return <AdminPage title={title} section="externalSite" />;

  const url = loginUrl(
    view.slug,
    process.env["APP_BASE_DOMAIN"]?.trim() || DEFAULT_APP_BASE_DOMAIN,
  );
  const linkText = t("login.linkText");
  const copyProps = {
    copyLabel: t("login.copy"),
    copiedLabel: t("login.copied"),
    failedLabel: t("login.copyFailed"),
  };

  return (
    <AdminPage
      title={title}
      lead={t("lead")}
      section="externalSite"
      breadcrumbs={[{ label: title }]}
      testId="admin-external-site"
    >
      <SavedNotice saved={query["mentve"] === "1"} />

      <section aria-labelledby="url-h" className="flex flex-col gap-3" data-testid="external-site">
        <h2 id="url-h" className="text-fs-5 font-semibold">
          {t("url.title")}
        </h2>
        <p className="max-w-prose text-muted">
          {view.publicSite ? t("url.leadPublicSite") : t("url.leadNoPublicSite")}
        </p>
        {!view.publicSite && view.url === null ? (
          <Alert tone="warning" title={t("url.missingTitle")}>
            <p>{t("url.missingBody")}</p>
          </Alert>
        ) : null}
        <EntityForm
          action={saveExternalSiteAction}
          fields={[
            {
              name: EXTERNAL_SITE_FIELD,
              label: t("url.label"),
              help: t("url.help"),
              kind: "text",
            },
          ]}
          values={{ [EXTERNAL_SITE_FIELD]: view.url ?? "" }}
          submitLabel={t("url.save")}
          cancelHref="/munkater"
          testId="external-site-form"
        />
      </section>

      <section
        aria-labelledby="login-h"
        className="flex max-w-2xl flex-col gap-4"
        data-testid="login-link"
      >
        <h2 id="login-h" className="text-fs-5 font-semibold">
          {t("login.title")}
        </h2>
        <p className="text-muted">{t("login.lead")}</p>
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-fs-4 font-semibold">{t("login.urlLabel")}</h3>
          <SnippetCopy value={url} testId="login-url" {...copyProps} />
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-fs-4 font-semibold">{t("login.linkLabel")}</h3>
          <SnippetCopy
            value={loginLinkSnippet(url, linkText)}
            testId="login-link-snippet"
            {...copyProps}
          />
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-fs-4 font-semibold">{t("login.buttonLabel")}</h3>
          <SnippetCopy
            value={loginButtonSnippet(url, linkText)}
            testId="login-button-snippet"
            {...copyProps}
          />
        </div>
        <p className="text-fs-2 text-muted">{t("login.note")}</p>
      </section>
    </AdminPage>
  );
}
