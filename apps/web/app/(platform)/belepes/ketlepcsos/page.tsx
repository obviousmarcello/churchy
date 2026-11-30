import type { Metadata } from "next";
import { Alert, buttonClasses } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { getSessionStatus } from "@/server/session";
import { AuthCard } from "../auth-card";
import { TwoFactorPrompt, TwoFactorSetup } from "./two-factor-forms";

export async function generateMetadata(): Promise<Metadata> {
  const [t, common] = await Promise.all([getT("public.login.twoFactor"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * *Kétlépcsős belépés* (`/belepes/ketlepcsos`): setting up an authenticator app (when the person's
 * role requires 2FA and they have none, or from *Fiókom*), or the code step of a sign-in.
 */
export default async function TwoFactorPage({ searchParams }: { searchParams: SearchParams }) {
  const [t, status, params] = await Promise.all([
    getT("public.login.twoFactor"),
    getSessionStatus(),
    searchParams,
  ]);
  if (!status.signedIn) {
    return (
      <AuthCard title={t("title")} testId="two-factor-card">
        <Alert tone="warning" title={t("expiredTitle")} data-testid="two-factor-expired">
          <p>{t("expiredBody")}</p>
          <p>
            <a href="/belepes" className={buttonClasses({ variant: "primary", size: "md" })}>
              {t("again")}
            </a>
          </p>
        </Alert>
      </AuthCard>
    );
  }
  const prompt = status.block === "two_factor_prompt" && params.beallitas === undefined;
  return (
    <AuthCard
      title={t("title")}
      lead={prompt ? t("promptLead") : t("setupLead")}
      testId="two-factor-card"
    >
      {prompt ? <TwoFactorPrompt /> : <TwoFactorSetup />}
    </AuthCard>
  );
}
