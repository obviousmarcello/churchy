import type { ReactNode } from "react";
import { Alert, Card, Reveal } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { demoModeEnabled } from "@/lib/demo/flag";
import { DISPLAY_FONT } from "@/components/platform/display-font";

/**
 * The frame of every sign-in screen (`/belepes/…`): one centred card with a large title and a
 * short lead, so the steps look and read the same on a phone. In demo mode a note points to the
 * role switcher, which replaces real sign-in there.
 */
export async function AuthCard({
  title,
  lead,
  children,
  testId,
}: {
  title: string;
  lead?: string | undefined;
  children: ReactNode;
  testId?: string;
}) {
  const t = await getT("public.login");
  return (
    <div className="mx-auto grid w-full max-w-(--content-max) place-items-center px-(--gutter) py-12 lg:py-20">
      <Reveal className="w-full max-w-lg">
        <Card variant="raised" as="section" padding="md" data-testid={testId}>
          <div className="grid gap-6 p-1 sm:p-2">
            <header className="grid gap-2">
              <h1
                className="m-0 text-[2.5rem] leading-none font-medium tracking-[-0.01em] text-primary"
                style={{ fontFamily: DISPLAY_FONT }}
              >
                {title}
              </h1>
              {lead ? <p className="m-0 text-fs-3 text-muted">{lead}</p> : null}
            </header>
            {demoModeEnabled() ? (
              <Alert tone="info" data-testid="auth-demo-note">
                <p>{t("demoNote")}</p>
              </Alert>
            ) : null}
            {children}
          </div>
        </Card>
      </Reveal>
    </div>
  );
}
