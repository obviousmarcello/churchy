import type { Metadata } from "next";
import { Alert, buttonClasses } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { AuthCard } from "../auth-card";
import { OpenLinkForm } from "./open-link-form";

export async function generateMetadata(): Promise<Metadata> {
  const [t, common] = await Promise.all([getT("public.login.link"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

/**
 * Landing page of the e-mail links (`/belepes/link?token_hash=…&type=email|recovery`). Opening the
 * link does nothing by itself: the *Belépés* button posts the token (`openLink`), so mail
 * scanners that open links cannot use up the one-time token.
 */
export default async function LinkPage({ searchParams }: { searchParams: SearchParams }) {
  const [t, params] = await Promise.all([getT("public.login.link"), searchParams]);
  const tokenHash = one(params.token_hash);
  const type = one(params.type);
  const recovery = type === "recovery";
  const complete = tokenHash !== null && (recovery || type === "email" || type === "magiclink");

  return (
    <AuthCard
      title={t("title")}
      lead={complete ? (recovery ? t("resetLead") : t("lead")) : undefined}
      testId="link-card"
    >
      {complete ? (
        <OpenLinkForm tokenHash={tokenHash} type={recovery ? "recovery" : "email"} />
      ) : (
        <Alert tone="warning" title={t("missingTitle")} data-testid="link-missing">
          <p>{t("missingBody")}</p>
          <p>
            <a href="/belepes" className={buttonClasses({ variant: "outline", size: "md" })}>
              {t("again")}
            </a>
          </p>
        </Alert>
      )}
    </AuthCard>
  );
}
