import { cache } from "react";
import { headers } from "next/headers";
import { notFound, unstable_rethrow } from "next/navigation";
import type { Repositories } from "@churchy/contracts";
import { SITE_DRAFT_HEADER } from "@/lib/site-base";
import { draftSiteRepositories } from "@/server/data-adapters";
import type { DraftSiteContent } from "@/server/site-builder/draft-site";

/**
 * The request-scoped side of the generated demo website: the repository seam asks here whether the
 * current request is under `/piszkozat/<token>/weboldal` (see `draft-site-load.ts` for how the site
 * is loaded, converted and cached, and the proxy for how the request is marked).
 */

/** What the repository seam serves for a request under a generated site. */
export interface DraftSite {
  readonly content: DraftSiteContent;
  readonly repos: Repositories;
}

/**
 * The generated site of the current request, or null when it is not a request under
 * `/piszkozat/<token>/weboldal` (the header is only ever set by the proxy). A token that no longer
 * names a live draft is a 404, whatever raced past the proxy.
 */
export const getDraftSite = cache(async (): Promise<DraftSite | null> => {
  let token: string | null;
  try {
    token = (await headers()).get(SITE_DRAFT_HEADER);
  } catch (error) {
    // Outside a request (unit tests, scripts) there is no site to serve. Next's own control flow
    // errors (dynamic rendering) must still pass.
    unstable_rethrow(error);
    return null;
  }
  if (token === null) return null;
  // Loaded on demand: the loader reaches the platform database (`server-only`), and every module
  // that resolves the request's church imports this file.
  const { loadDraftSite } = await import("@/server/draft-site-load");
  const content = await loadDraftSite(token);
  if (content === null) notFound();
  return { content, repos: draftSiteRepositories(content) };
});
