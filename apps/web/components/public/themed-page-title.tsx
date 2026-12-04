import type { ComponentProps } from "react";
import { BoardPageTitle } from "@/components/tabla/board-header";
import { BulletinPageTitle } from "@/components/ujsag/page-title";
import { publicThemeStructure } from "@/server/public-theme";

/**
 * The title block of a sub-page that Tábla's pages already build with `BoardPageTitle`: on an
 * Újság site the same content (breadcrumbs, `h1`, lead, meta, actions) is set as the bulletin's
 * headline on a 3 px rule instead of on the board.
 */
export async function ThemedPageTitle(props: ComponentProps<typeof BoardPageTitle>) {
  if ((await publicThemeStructure()) === "bulletin") return <BulletinPageTitle {...props} />;
  return <BoardPageTitle {...props} />;
}
