import { notFound } from "next/navigation";
import { getT } from "@/i18n/server";
import { canOpenOrgSection } from "@/server/org-nav";

/**
 * Stand-in for a portal section whose deliverable has not been built (*Sablonok*: D-86;
 * *Portál munkatársai*). The route and the permission check are final; the section's deliverable
 * replaces the body. A section the actor may not open is a 404.
 */
export async function PortalPlaceholder({ section }: { section: "orgTemplates" | "orgMembers" }) {
  if (!(await canOpenOrgSection(section))) notFound();
  const [nav, t] = await Promise.all([getT("common.nav"), getT("portal.placeholder")]);
  const title = nav(`sections.${section}`);
  return (
    <div className="flex flex-col gap-4" data-testid="portal-placeholder" data-section={section}>
      <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em] text-balance">
        {title}
      </h1>
      {/* An honest empty state: what this section will hold, without promising a date. */}
      <div className="max-w-prose rounded-card bg-surface-sunken px-5 py-6">
        <p className="m-0 font-semibold">{t("title")}</p>
        <p className="mt-1 mb-0 text-muted">{t(section)}</p>
      </div>
    </div>
  );
}
