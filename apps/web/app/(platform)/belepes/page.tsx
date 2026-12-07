import type { Metadata } from "next";
import { ArrowLeftIcon } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { DEMO_ACCOUNTS } from "@/lib/demo/accounts";
import { demoModeEnabled } from "@/lib/demo/flag";
import { getAuthProvider } from "@/server/auth";
import { demoDirectory } from "@/server/data-adapters";
import { LoginForm, type LoginAccount } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const [t, common] = await Promise.all([getT("public.login"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Sign-in for *szolgálók* and *munkatársak* (`/belepes`): e-mail and password, a magic link and
 * the forgotten-password stub. The identity provider is behind `getAuthProvider()` (the mock in
 * demo mode, Supabase Auth when configured, `server/auth.ts`). In demo mode a collapsed *Demo
 * fiókok* panel lists the fictitious accounts; a deployment with no identity provider shows a
 * notice instead of the form. `?egyhaz=<slug>` (the
 * church site's *Belépés* link) makes the person sign in to that church.
 */
export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const [t, personas, destinations, params] = await Promise.all([
    getT("public.login"),
    getT("common.demo.personas"),
    getT("public.login.demo.destinations"),
    searchParams,
  ]);
  const demo = demoModeEnabled();
  const slug = typeof params.egyhaz === "string" ? params.egyhaz : null;
  const churchSlug =
    demo && slug !== null && demoDirectory().contexts.some((c) => c.slug === slug) ? slug : null;

  const accounts: LoginAccount[] = demo
    ? DEMO_ACCOUNTS.map((a) => ({
        email: a.email,
        role: personas(a.persona),
        destination: destinations(a.home),
      }))
    : [];

  return (
    <div className="mx-auto w-full max-w-md px-(--gutter) py-12 lg:py-20">
      <section className="grid gap-8" data-testid="login-card">
        <header className="grid gap-2">
          <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
            {t("title")}
          </h1>
          <p className="m-0 text-fs-3 text-muted">{t("lead")}</p>
        </header>
        <LoginForm
          accounts={accounts}
          unavailable={!getAuthProvider().available()}
          linkError={params.hiba === "link"}
          churchSlug={churchSlug}
          demoPassword={t("demo.password")}
        />
        <p className="m-0 border-t border-border pt-6">
          <a
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 text-fs-3 font-medium text-muted no-underline hover:text-text hover:underline hover:underline-offset-4"
          >
            <ArrowLeftIcon size="sm" />
            {t("back")}
          </a>
        </p>
      </section>
    </div>
  );
}
