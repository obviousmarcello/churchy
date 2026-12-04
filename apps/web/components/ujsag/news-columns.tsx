import type { HomeSection } from "@churchy/contracts";
import { ArrowRightIcon, FormattedDate } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { DEFAULT_COUNT, sectionCount } from "@/lib/home/sections";
import { NEWS_PATH, newsPath } from "@/lib/news/public-news";
import { listPublicNews } from "@/server/public-news";
import { getSiteHref } from "@/server/site-base";

/**
 * The `news` section of the home in Újság: the latest posts as bulletin columns under a 3 px rule,
 * each with its date and category in mono, a heavy headline and the lead, columns divided by 1.5 px
 * vertical rules. No cards, no boxes.
 */
export async function NewsColumns({ section }: { section: HomeSection }) {
  const [t, bulletin, result, href] = await Promise.all([
    getT("public.home"),
    getT("public.bulletin"),
    listPublicNews(1),
    getSiteHref(),
  ]);
  const posts = result.items.slice(0, sectionCount(section.settings, DEFAULT_COUNT.news));
  return (
    <section
      aria-labelledby="home-news"
      data-testid="home-news"
      data-home-section="news"
      className="mx-auto w-full max-w-(--content-max) px-(--gutter) py-10 lg:py-14"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 pb-3">
        <h2
          id="home-news"
          className="text-[clamp(1.875rem,1.3rem+2.6vw,3rem)] leading-none font-extrabold tracking-[-0.03em]"
        >
          {t("newsTitle")}
        </h2>
        <a
          href={href(NEWS_PATH)}
          className="inline-flex min-h-11 items-center gap-1.5 font-mono text-[0.8125rem] text-ink underline decoration-spot decoration-2 underline-offset-[0.35em] hover:decoration-4"
        >
          {t("newsAll")}
          <ArrowRightIcon className="size-4" />
        </a>
      </div>
      {posts.length === 0 ? (
        <div className="pt-4">
          <p className="text-fs-4">{t("newsEmpty")}</p>
          <p className="text-muted">{t("newsEmptyHint")}</p>
        </div>
      ) : (
        <ol className="grid md:grid-cols-3">
          {posts.map((post) => (
            <li
              key={post.id}
              data-testid="home-news-item"
              className="relative grid content-start gap-2 border-t-[1.5px] border-ink py-5 first:border-t-0 md:border-t-0 md:border-l-[1.5px] md:px-6 md:first:border-l-0 md:first:pl-0 md:last:pr-0"
            >
              <p className="font-mono text-[0.75rem] uppercase">
                {post.publishedAt ? <FormattedDate value={post.publishedAt} /> : null}
                {post.categories.length > 0 ? (
                  <>
                    {post.publishedAt ? " · " : null}
                    <span className="text-muted">{post.categories.join(", ")}</span>
                  </>
                ) : null}
              </p>
              <h3 className="text-[1.5rem] leading-[1.05] font-extrabold tracking-[-0.025em] text-balance">
                <a
                  href={href(newsPath(post))}
                  className="text-ink no-underline after:absolute after:inset-0 hover:underline hover:decoration-spot hover:decoration-[4px] hover:underline-offset-4"
                >
                  {post.title}
                </a>
              </h3>
              {post.lead ? (
                <p className="line-clamp-4 text-fs-3 leading-snug text-muted">{post.lead}</p>
              ) : null}
              <p className="font-mono text-[0.75rem] uppercase" aria-hidden="true">
                {bulletin("newsMore")} →
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
