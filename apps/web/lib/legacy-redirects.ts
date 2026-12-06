/**
 * Permanent redirects (308) of URLs that moved when the surfaces were merged into the one
 * Munkatér app. `next.config.ts` serves them before the app (and the proxy) runs, so an old
 * bookmark or link keeps working; query strings (`?mentve=1`) are carried over by Next.
 *
 * Order matters: the first matching rule wins, so fixed segments (`uj`) come before `:id`.
 */
export interface LegacyRedirect {
  readonly source: string;
  readonly destination: string;
  readonly permanent: true;
}

const permanent = (source: string, destination: string): LegacyRedirect => ({
  source,
  destination,
  permanent: true,
});

/**
 * One Események section (owner decision 2026-12-06): the website events of `/admin/esemenyek`
 * live in `/munkater/esemenyek`. An event's old URL was its editor, which is `szerkesztes`.
 */
export const EVENT_REDIRECTS: readonly LegacyRedirect[] = [
  permanent("/admin/esemenyek", "/munkater/esemenyek"),
  permanent("/admin/esemenyek/uj", "/munkater/esemenyek/uj"),
  permanent("/admin/esemenyek/:id/elonezet", "/munkater/esemenyek/:id/elonezet"),
  permanent("/admin/esemenyek/:id", "/munkater/esemenyek/:id/szerkesztes"),
];

/** All legacy redirects of the app. */
export const LEGACY_REDIRECTS: readonly LegacyRedirect[] = [...EVENT_REDIRECTS];
