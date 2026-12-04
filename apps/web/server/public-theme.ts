import { cache } from "react";
import { getPublicSite } from "@/server/public-seo";

/**
 * How the request's church site is built. The two redesigned themes change the structure of the
 * header, page titles, home and schedule, not only the tokens, so those components branch on it:
 *
 * - `board`: Tábla (theme A), the hymn board;
 * - `bulletin`: Újság (theme B), the riso bulletin;
 * - `default`: the older themes, which differ by tokens only.
 *
 * Memoized per request.
 */
export type PublicThemeStructure = "board" | "bulletin" | "default";

export const publicThemeStructure = cache(async (): Promise<PublicThemeStructure> => {
  const site = await getPublicSite();
  const themeId = site?.config.theme.themeId;
  return themeId === "tabla" ? "board" : themeId === "ujsag" ? "bulletin" : "default";
});

/** Whether the request's church site uses Tábla (theme A, the hymn board). */
export const isBoardSite = cache(async (): Promise<boolean> => {
  return (await publicThemeStructure()) === "board";
});

/** Whether the request's church site uses Újság (theme B, the riso bulletin). */
export const isBulletinSite = cache(async (): Promise<boolean> => {
  return (await publicThemeStructure()) === "bulletin";
});
