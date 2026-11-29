import type { PageBlock } from "@churchy/contracts";
import { PageBlocks } from "@churchy/ui";
import { getT } from "@/i18n/server";
import { getBlockMedia } from "@/server/public-pages";
import { getSiteHref, isDraftSite } from "@/server/site-base";
import { getPublicCtx } from "@/server/public-site";
import { getRequestRepositories } from "@/server/repositories";

/**
 * Page blocks of a public page (D-16) through the allow-list renderer of `@churchy/ui`, with the
 * page's public media resolved and the Hungarian labels from `public.blocks`.
 */
export async function PublicBlocks({
  blocks,
  className,
}: {
  blocks: readonly PageBlock[];
  className?: string;
}) {
  const [t, media, siteHref] = await Promise.all([
    getT("public.blocks"),
    getBlockMedia({ blocks: [...blocks] }),
    getSiteHref(),
  ]);
  // A call-to-action to a page of the church leads to it under the site's base path (demo).
  // A generated demo website never loads images of the third-party site it was made from: the
  // image blocks show neutral placeholders that name the alt text (the media rows carry no file).
  const placeholders: Record<string, { alt: string }> = {};
  if (await isDraftSite()) {
    const ids = blocks.flatMap((b) => (b.type === "image" ? [b.mediaId] : []));
    if (ids.length > 0) {
      const [ctx, repos] = await Promise.all([getPublicCtx(), getRequestRepositories()]);
      for (const m of await repos.media.getMany(ctx, ids)) {
        if (m.kind === "image") placeholders[m.id] = { alt: m.decorative ? "" : (m.alt ?? "") };
      }
    }
  }
  const linked = blocks.map((b) => (b.type === "cta" ? { ...b, href: siteHref(b.href) } : b));
  return (
    <PageBlocks
      blocks={linked}
      images={media.images}
      placeholders={placeholders}
      files={media.files}
      className={className}
      labels={{
        gallery: t("gallery"),
        imagePlaceholder: t("imagePlaceholder"),
        fileInfo: (file) => t("fileInfo", { kilobytes: file.kilobytes }),
        embed: {
          notice: (provider) => t("embedNotice", { provider }),
          load: t("embedLoad"),
          frameTitle: (provider) => t("embedFrameTitle", { provider }),
        },
      }}
    />
  );
}
