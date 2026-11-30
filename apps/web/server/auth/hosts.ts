/**
 * Where a session may exist (D-04, SDD §4.1, C-04): deny by default. A session cookie is set or
 * read only on
 *
 * - a host under the app base domain (`<slug>.churchy.hu`, `<org-slug>.churchy.hu`,
 *   `platform.churchy.hu`; `APP_BASE_DOMAIN`, default `churchy.hu`), or
 * - a host listed in `AUTH_ALLOWED_HOSTS` (comma-separated exact host names: local development and
 *   staging deployments that have no app domain yet, e.g. a `*.vercel.app` preview).
 *
 * Everything else — the neutral public domain, custom church domains, unknown hosts — gets no
 * cookie, so a public site can never start or carry a session.
 */

export interface SessionHostEnv {
  readonly APP_BASE_DOMAIN?: string | undefined;
  readonly PUBLIC_BASE_DOMAIN?: string | undefined;
  readonly AUTH_ALLOWED_HOSTS?: string | undefined;
}

/** Lower-cased host without port or trailing dot; `null` when it is not a plausible host name. */
function bareHost(host: string | null | undefined): string | null {
  if (typeof host !== "string") return null;
  const bare = host.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  return /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/.test(bare) ? bare : null;
}

function allowedHosts(env: SessionHostEnv): Set<string> {
  return new Set(
    (env.AUTH_ALLOWED_HOSTS ?? "")
      .split(",")
      .map((h) => bareHost(h))
      .filter((h): h is string => h !== null),
  );
}

/** Whether a session cookie may be set and read on this host. */
export function sessionHostAllowed(
  host: string | null | undefined,
  env: SessionHostEnv = process.env,
): boolean {
  const bare = bareHost(host);
  if (bare === null) return false;
  const publicBase = bareHost(env.PUBLIC_BASE_DOMAIN);
  // The neutral public domain never carries a session, even if listed or nested under the app base.
  if (publicBase !== null && (bare === publicBase || bare.endsWith(`.${publicBase}`))) return false;
  if (allowedHosts(env).has(bare)) return true;
  const appBase = bareHost(env.APP_BASE_DOMAIN) ?? "churchy.hu";
  if (!bare.endsWith(`.${appBase}`)) return false;
  const label = bare.slice(0, -(appBase.length + 1));
  // Exactly one label: `<slug>.churchy.hu`, never `www.x.churchy.hu` or the bare base domain.
  return label.length > 0 && !label.includes(".");
}
