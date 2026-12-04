import { ArrowRightIcon, PersonName } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { groupStaff } from "@/lib/pages/public-pages";
import { termRoutePath } from "@/lib/term-routes";
import { getPublicSite, listPublicStaff } from "@/server/public-pages";
import { getSiteHref } from "@/server/site-base";

/** People the home names (the clergy and staff, not the whole council). */
const SHOWN = 4;

/**
 * "Akikkel találkozol": the first people the church marked public (clergy, then staff), as short
 * mono-and-grotesque columns with a link to the whole team. Nothing when the staff module is off
 * or nobody is public. Names are family name first (`<PersonName>`); no contact details here,
 * those live on the staff page.
 */
export async function PeopleRow() {
  const [site, t, staff, href] = await Promise.all([
    getPublicSite(),
    getT("public.bulletin"),
    getT("public.staff"),
    getSiteHref(),
  ]);
  if (site === null || !site.config.modules.staff) return null;
  const people = groupStaff(await listPublicStaff())
    .filter(({ group }) => group === "clergy" || group === "staff")
    .flatMap(({ people: list }) => list)
    .slice(0, SHOWN);
  if (people.length === 0) return null;
  return (
    <section
      aria-labelledby="home-people"
      data-testid="home-people"
      data-home-section="people"
      className="mx-auto w-full max-w-(--content-max) px-(--gutter) py-10 lg:py-14"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 pb-3">
        <h2
          id="home-people"
          className="text-[clamp(1.875rem,1.3rem+2.6vw,3rem)] leading-none font-extrabold tracking-[-0.03em]"
        >
          {t("peopleTitle")}
        </h2>
        <a
          href={href(termRoutePath(staff, "staffSection"))}
          className="inline-flex min-h-11 items-center gap-1.5 font-mono text-[0.8125rem] text-ink underline decoration-spot decoration-2 underline-offset-[0.35em] hover:decoration-4"
        >
          {t("peopleAll")}
          <ArrowRightIcon className="size-4" />
        </a>
      </div>
      <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-4">
        {people.map((person) => (
          <li key={person.id} className="border-b-[1.5px] border-ink py-4 lg:border-b-0">
            <p className="text-fs-5 leading-tight font-bold tracking-[-0.01em]">
              <PersonName
                name={{
                  familyName: person.familyName,
                  givenName: person.givenName,
                  prefix: person.prefix ?? undefined,
                  suffix: person.suffix ?? undefined,
                }}
              />
            </p>
            {person.roleTitle ? (
              <p className="mt-1 font-mono text-[0.75rem] leading-snug text-muted uppercase">
                {person.roleTitle}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
