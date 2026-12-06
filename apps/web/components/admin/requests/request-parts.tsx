import Link from "next/link";
import { Badge, type BadgeTone } from "@churchy/ui";
import type { RequestStatus } from "@churchy/contracts";
import { getT } from "@/i18n/server";

const tones: Record<RequestStatus, BadgeTone> = {
  uj: "info",
  folyamatban: "warning",
  lezart: "neutral",
};

/** *Új* / *Folyamatban* / *Lezárt* as a labelled badge. */
export async function RequestStatusBadge({ status }: { status: RequestStatus }) {
  const t = await getT("admin.requests.status");
  return (
    <Badge tone={tones[status]} data-status={status} data-testid="request-status">
      {t(status)}
    </Badge>
  );
}

/** The two screens of the section: inbox and form builder. */
export async function RequestsTabs({ current }: { current: "inbox" | "forms" }) {
  const t = await getT("admin.requests.tabs");
  const tabs = [
    { id: "inbox", href: "/munkater/weboldal/kerelmek", label: t("inbox") },
    { id: "forms", href: "/munkater/weboldal/kerelmek/urlapok", label: t("forms") },
  ] as const;
  return (
    <nav aria-label={t("label")} data-testid="requests-tabs">
      <ul className="m-0 flex list-none flex-wrap gap-6 border-b border-border p-0">
        {tabs.map((tab) => (
          <li key={tab.id}>
            <Link
              href={tab.href}
              aria-current={tab.id === current ? "page" : undefined}
              className={
                "-mb-px inline-flex min-h-11 items-center border-b-2 px-1 no-underline transition-colors duration-(--dur-2) " +
                (tab.id === current
                  ? "border-primary font-semibold text-text"
                  : "border-transparent font-medium text-muted hover:text-text")
              }
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
