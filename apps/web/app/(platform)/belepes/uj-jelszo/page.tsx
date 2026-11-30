import type { Metadata } from "next";
import { Alert, buttonClasses } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { getSessionStatus } from "@/server/session";
import { AuthCard } from "../auth-card";
import { NewPasswordForm } from "./new-password-form";

export async function generateMetadata(): Promise<Metadata> {
  const [t, common] = await Promise.all([getT("public.login.newPassword"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/** *Új jelszó* (`/belepes/uj-jelszo`): reached from a password-reset link (signed in by it). */
export default async function NewPasswordPage() {
  const [t, status] = await Promise.all([getT("public.login.newPassword"), getSessionStatus()]);
  return (
    <AuthCard
      title={t("title")}
      lead={status.signedIn ? t("lead") : undefined}
      testId="new-password-card"
    >
      {status.signedIn ? (
        <NewPasswordForm />
      ) : (
        <Alert tone="warning" title={t("expiredTitle")} data-testid="new-password-expired">
          <p>{t("expiredBody")}</p>
          <p>
            <a href="/belepes" className={buttonClasses({ variant: "primary", size: "md" })}>
              {t("again")}
            </a>
          </p>
        </Alert>
      )}
    </AuthCard>
  );
}
