import { cache } from "react";
import { getPublicSite } from "@/server/public-seo";

/**
 * Whether the request's church site uses Tábla (theme A, the hymn board). Tábla changes the
 * structure of the header, page titles, home and schedule, not only the tokens, so those
 * components branch on it. Memoized per request.
 */
export const isBoardSite = cache(async (): Promise<boolean> => {
  const site = await getPublicSite();
  return site?.config.theme.themeId === "tabla";
});
