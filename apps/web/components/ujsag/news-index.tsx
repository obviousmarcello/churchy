import type { Post } from "@churchy/contracts";
import { FormattedDate } from "@churchy/ui";

/**
 * The news index in Újság: the newest post is the lead story (a heavy headline and its lead), the
 * others follow as a dated column between 1.5 px ink rules, each with its date and category in
 * mono. No cards, no boxes; every post is one link. Keeps the `news-list` / `news-item` test ids of
 * the default list.
 */
export function BulletinNewsList({
  posts,
  hrefFor,
}: {
  posts: readonly Post[];
  hrefFor: (post: Post) => string;
}) {
  return (
    <ul
      data-testid="news-list"
      className="grid gap-x-12 md:grid-cols-2 [&>li:first-child]:border-t-0 [&>li:first-child]:pb-8 md:[&>li:first-child]:col-span-2 [&>li:nth-child(2)]:border-t-[3px] md:[&>li:nth-child(3)]:border-t-[3px]"
    >
      {posts.map((post, index) => (
        <li
          key={post.id}
          className="relative grid content-start gap-2 border-t-[1.5px] border-ink py-5"
        >
          <div
            className="grid content-start gap-2"
            data-testid="news-item"
            data-slug={post.slug}
            data-published={post.publishedAt ?? undefined}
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
            <h3
              className={
                index === 0
                  ? "text-[clamp(2rem,1.2rem+3.4vw,3.5rem)] leading-[0.98] font-extrabold tracking-[-0.03em] text-balance"
                  : "text-[1.375rem] leading-[1.08] font-extrabold tracking-[-0.02em] text-balance"
              }
            >
              <a
                href={hrefFor(post)}
                className="text-ink no-underline after:absolute after:inset-0 hover:underline hover:decoration-spot hover:decoration-[4px] hover:underline-offset-4"
              >
                {post.title}
              </a>
            </h3>
            {post.lead ? (
              <p
                className={
                  index === 0
                    ? "max-w-[34em] text-[1.125rem] leading-snug text-muted"
                    : "line-clamp-3 text-fs-3 leading-snug text-muted"
                }
              >
                {post.lead}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
