import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Alert, Button } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { encodeContextCookie } from "@/server/auth/context";
import { getAuthenticatedRequest } from "@/server/auth/resolve";
import { contextNames } from "@/server/auth/runtime";
import { chooseContext } from "@/server/auth-actions";
import { AuthCard } from "../auth-card";

export async function generateMetadata(): Promise<Metadata> {
  const [t, common] = await Promise.all([getT("public.login.context"), getT("common")]);
  return {
    title: `${t("metaTitle")} · ${common("appName")}`,
    robots: { index: false, follow: false },
  };
}

const collator = new Intl.Collator("hu");

/**
 * *Hol dolgozol most?* (`/belepes/kornyezet`): a person with memberships in several churches and/or
 * a diocese picks the context of the session (*Egyházmegye ↔ Plébánia*). Only their own
 * memberships are listed; the choice is checked again by `chooseContext`.
 */
export default async function ContextPage() {
  const [t, auth] = await Promise.all([getT("public.login.context"), getAuthenticatedRequest()]);
  if (auth === null) redirect("/belepes");
  const tenantIds = auth.user.memberships.map((m) => m.tenantId);
  const orgIds = auth.user.orgMemberships.map((m) => m.orgId);
  const names = await contextNames(tenantIds, orgIds);
  const options = [
    ...orgIds.map((id) => ({
      value: encodeContextCookie({ kind: "org", orgId: id }),
      name: names.orgs.get(id) ?? id,
      kind: t("diocese"),
    })),
    ...tenantIds.map((id) => ({
      value: encodeContextCookie({ kind: "tenant", tenantId: id }),
      name: names.tenants.get(id) ?? id,
      kind: t("church"),
    })),
  ].sort((a, b) => collator.compare(a.name, b.name));
  const current = auth.context === null ? null : encodeContextCookie(auth.context);

  return (
    <AuthCard
      title={t("title")}
      lead={options.length > 0 ? t("lead") : undefined}
      testId="context-card"
    >
      {options.length === 0 ? (
        <Alert tone="info" data-testid="context-none">
          <p>{t("none")}</p>
        </Alert>
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0" data-testid="context-options">
          {options.map((o) => (
            <li key={o.value}>
              <form
                action={chooseContext}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-4"
              >
                <input type="hidden" name="context" value={o.value} />
                <span className="grid">
                  <span className="text-fs-3 font-semibold">{o.name}</span>
                  <span className="text-fs-2 text-muted">{o.kind}</span>
                </span>
                {o.value === current ? (
                  <span className="text-fs-2 font-semibold text-muted">{t("current")}</span>
                ) : (
                  <Button type="submit" variant="primary" size="md">
                    {t("choose")}
                  </Button>
                )}
              </form>
            </li>
          ))}
        </ul>
      )}
    </AuthCard>
  );
}
