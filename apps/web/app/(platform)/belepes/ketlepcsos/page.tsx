import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SignOutButton } from "@/components/sign-out-button";
import { getT } from "@/i18n/server";
import { destinationAfterSignIn } from "@/server/auth";
import { createSupabaseServerClient, getSupabaseSession } from "@/server/supabase-auth";
import { supabaseAuthConfigured } from "@/server/supabase-config";
import { MfaForm } from "./mfa-form";

// Reads the caller's session cookies.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [t, common] = await Promise.all([getT("public.login.mfa"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * The second step of sign-in (`/belepes/ketlepcsos`, SDD §13): the person has passed the password or
 * the magic link and now enrols a TOTP authenticator (first time, with a QR code) or enters its
 * current code. Mandatory for platform operators, church owners/admins, leaders and HR roles. Real
 * sign-in only: without Supabase Auth (or in demo mode) there is nothing to do here.
 */
export default async function MfaPage() {
  const session = await getSupabaseSession();
  if (session === null) {
    // No Supabase Auth on this deployment: the page does not exist; otherwise sign in first.
    if (!supabaseAuthConfigured()) notFound();
    redirect("/belepes");
  }
  const client = await createSupabaseServerClient();
  if (session.level === "aal2")
    redirect((await destinationAfterSignIn(client, session.userId)) ?? "/");

  const [t, listed] = await Promise.all([getT("public.login.mfa"), client.auth.mfa.listFactors()]);
  const factorId = listed.data?.totp[0]?.id ?? null;

  return (
    <div className="mx-auto w-full max-w-md px-(--gutter) py-12 lg:py-20">
      <section className="grid gap-8" data-testid="mfa-card">
        <header className="grid gap-2">
          <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
            {t("title")}
          </h1>
          <p className="m-0 text-fs-3 text-muted">
            {factorId === null ? t("enrolLead") : t("challengeLead")}
          </p>
        </header>
        <MfaForm challengeFactorId={factorId} />
        <div className="border-t border-border pt-6">
          <SignOutButton label={t("cancel")} />
        </div>
      </section>
    </div>
  );
}
