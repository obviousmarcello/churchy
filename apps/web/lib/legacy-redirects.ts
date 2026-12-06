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

/**
 * One Munkatér app (owner decision 2026-12-06): everything that lived under `/admin` is now under
 * `/munkater`. Website editing is `/munkater/weboldal/…`, tenant settings are
 * `/munkater/beallitasok/…`; the sections keep their Hungarian slugs. `:path*` carries any depth
 * (`uj`, `:id`, `:id/elonezet`, `urlapok/:key`, `fizetes/:id/visszaigazolas`, …) and Next keeps the
 * query string (`?mentve=1`). The `/admin` dashboard becomes the Weboldal overview, not *Ma*, which
 * is the personal home.
 */
const WEBSITE_SECTIONS = [
  "hirdetesek",
  "hirek",
  "oldalak",
  "rend",
  "helyszinek",
  "munkatarsak",
  "kerelmek",
  "megjelenes",
  "modulok",
] as const;
const SETTINGS_SECTIONS = [
  "felhasznalok",
  "csomag",
  "szamlazas",
  "domain",
  "egyhazmegye",
  "inditas",
  "termek",
] as const;

export const ADMIN_REDIRECTS: readonly LegacyRedirect[] = [
  permanent("/admin", "/munkater/weboldal"),
  ...WEBSITE_SECTIONS.map((s) => permanent(`/admin/${s}/:path*`, `/munkater/weboldal/${s}/:path*`)),
  ...SETTINGS_SECTIONS.map((s) =>
    permanent(`/admin/${s}/:path*`, `/munkater/beallitasok/${s}/:path*`),
  ),
];

/** All legacy redirects of the app, the most specific first. */
export const LEGACY_REDIRECTS: readonly LegacyRedirect[] = [...EVENT_REDIRECTS, ...ADMIN_REDIRECTS];
