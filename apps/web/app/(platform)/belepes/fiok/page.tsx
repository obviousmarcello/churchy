import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Alert, Button, buttonClasses } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { getAuthenticatedRequest } from "@/server/auth/resolve";
import { signOutEverywhere } from "@/server/auth-actions";
import { AuthCard } from "../auth-card";

export async function generateMetadata(): Promise<Metadata> {
  const [t, common] = await Promise.all([getT("public.login.account"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * *Fiókom* (`/belepes/fiok`): two-factor status and *Kijelentkezés minden eszközről*, which revokes
 * every session of the account on the Auth server (effective on the next request of each device).
 */
export default async function AccountPage() {
  const [t, auth] = await Promise.all([getT("public.login.account"), getAuthenticatedRequest()]);
  if (auth === null) redirect("/belepes");
  const contexts = auth.user.memberships.length + auth.user.orgMemberships.length;
  return (
    <AuthCard title={t("title")} lead={t("lead")} testId="account-card">
      <Alert tone={auth.hasTwoFactor ? "success" : "info"} data-testid="account-two-factor">
        <p>{auth.hasTwoFactor ? t("twoFactorOn") : t("twoFactorOff")}</p>
        {auth.hasTwoFactor ? null : (
          <p>
            <a
              href="/belepes/ketlepcsos?beallitas=1"
              className={buttonClasses({ variant: "outline", size: "md" })}
            >
              {t("twoFactorSetup")}
            </a>
          </p>
        )}
      </Alert>
      {contexts > 1 ? (
        <p className="m-0">
          <a
            href="/belepes/kornyezet"
            className={buttonClasses({ variant: "outline", size: "md" })}
          >
            {t("switchContext")}
          </a>
        </p>
      ) : null}
      <section className="grid gap-3" aria-labelledby="devices-title">
        <h2 id="devices-title" className="m-0 text-fs-4">
          {t("devicesTitle")}
        </h2>
        <p className="m-0">{t("devicesBody")}</p>
        <form action={signOutEverywhere}>
          <Button type="submit" variant="destructive" size="md" data-testid="sign-out-everywhere">
            {t("signOutEverywhere")}
          </Button>
        </form>
      </section>
    </AuthCard>
  );
}
