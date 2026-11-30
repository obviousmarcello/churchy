/**
 * Session context (D-04, SDD §25.7): a signed-in person acts either in one church (tenant) or in
 * one diocese (organization), never both, and switching is explicit (*Egyházmegye ↔ Plébánia*).
 * This module only decides *which* context applies; the actor's roles come from the membership
 * row of that context (`server/session.ts`), so a stale or forged context cookie grants nothing.
 */

export type SessionContext =
  | { readonly kind: "tenant"; readonly tenantId: string }
  | { readonly kind: "org"; readonly orgId: string };

export interface ContextMemberships {
  /** Churches with an active membership. */
  readonly tenantIds: readonly string[];
  /** Dioceses with an organization membership. */
  readonly orgIds: readonly string[];
}

/** What the request's host says, if anything (`<slug>.churchy.hu` / `<org-slug>.churchy.hu`). */
export type HostContext =
  | { readonly kind: "tenant"; readonly tenantId: string }
  | { readonly kind: "org"; readonly orgId: string }
  | null;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `t:<uuid>` / `o:<uuid>` → context; anything else → `null`. */
export function parseContextCookie(value: string | undefined | null): SessionContext | null {
  if (typeof value !== "string") return null;
  const match = /^([to]):(.+)$/.exec(value);
  if (!match || !UUID_RE.test(match[2]!)) return null;
  const id = match[2]!.toLowerCase();
  return match[1] === "t" ? { kind: "tenant", tenantId: id } : { kind: "org", orgId: id };
}

export function encodeContextCookie(context: SessionContext): string {
  return context.kind === "tenant" ? `t:${context.tenantId}` : `o:${context.orgId}`;
}

function holds(memberships: ContextMemberships, context: SessionContext): boolean {
  return context.kind === "tenant"
    ? memberships.tenantIds.includes(context.tenantId)
    : memberships.orgIds.includes(context.orgId);
}

/**
 * The context a request acts in:
 *
 * 1. A host that names a church or diocese wins; without a membership there the person is a
 *    visitor of that host (`null`), never silently moved to another context.
 * 2. Otherwise the chosen context (cookie), if the person still holds that membership.
 * 3. Otherwise their only context, when they have exactly one; with several, none is picked
 *    until they choose (`null`), so a diocesan officer never lands in a parish by accident.
 */
export function resolveContext(
  memberships: ContextMemberships,
  host: HostContext,
  chosen: SessionContext | null,
): SessionContext | null {
  if (host !== null) return holds(memberships, host) ? host : null;
  if (chosen !== null && holds(memberships, chosen)) return chosen;
  const all: SessionContext[] = [
    ...memberships.tenantIds.map((tenantId) => ({ kind: "tenant", tenantId }) as const),
    ...memberships.orgIds.map((orgId) => ({ kind: "org", orgId }) as const),
  ];
  return all.length === 1 ? all[0]! : null;
}
