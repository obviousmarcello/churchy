/**
 * DB adapter of module `organizations` (`OrganizationRepo`, SDD §25.7, §19.3, D-84…D-89):
 * dioceses and districts, their members, the links to parishes, HR delegations, bulk deals and
 * the status-only parish overview.
 *
 * Which connection serves which scope (never the raw `Db`, only the two adapter bases):
 * - platform tables (`organizations`, `org_memberships`, `deals`, `tenants`) and the
 *   organization's side of `org_links` / `org_delegations` — platform role (`DbDeps.platform`,
 *   `DATABASE_URL_PLATFORM`). Migration 0036 keys its policies on the declared `app.org_id` (links,
 *   delegations of ACTIVELY linked parishes, members) or admits only the platform ctx
 *   (`organizations`, `deals`), so a bug in a query here still cannot reach another organization.
 * - the parish's side of `org_links` / `org_delegations` — `churchy_app` with the declared tenant
 *   (`tenant_isolation`): a parish approves or revokes its links and writes its delegations.
 *
 * An organization ctx sees nothing of a parish's content: only the link, the active delegations
 * and the status overview (name, slug, launched, link status) are readable (SDD §25.7). HR content
 * reaches an organization through the HR module's own policies, not here.
 */
import {
  ContractError,
  DealInputSchema,
  IdSchema,
  OrgDelegationSchema,
  OrgMembershipInputSchema,
  OrganizationInputSchema,
  conflict,
  ctxScope,
  isAnonymous,
  parseInput,
  requireOrgId,
  requirePlatform,
  requireTenantId,
  validationError,
  type Ctx,
  type CtxScope,
  type Deal,
  type OrgDelegation,
  type OrgLink,
  type OrgMembership,
  type Organization,
  type OrganizationRepo,
  type ParishStatus,
} from "@churchy/contracts";
import { and, asc, eq, or, sql } from "drizzle-orm";
import type { Tx } from "../client";
import { deals, orgDelegations, orgLinks, orgMemberships, organizations, tenants } from "../schema";
import {
  asUuid,
  expectRow,
  isoInstant,
  isoInstantOrNull,
  requireUuid,
  type DbAdapterBase,
} from "./base";
import type { DbDeps } from "./platform-base";

type OrgRow = typeof organizations.$inferSelect;
type MemberRow = typeof orgMemberships.$inferSelect;
type LinkRow = typeof orgLinks.$inferSelect;
type DealRow = typeof deals.$inferSelect;

function toOrganization(row: OrgRow): Organization {
  return {
    id: row.id,
    kind: row.kind as Organization["kind"], // the pg enum is generated from the contract enum
    name: row.name,
    slug: row.slug,
    denomination: row.denomination as Organization["denomination"],
    settings: row.settings,
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

function toMember(row: MemberRow): OrgMembership {
  return {
    orgId: row.orgId,
    userId: row.userId,
    roles: row.roles as OrgMembership["roles"],
    categoryScopes: row.categoryScopes,
    parishScopes: row.parishScopes,
  };
}

function toLink(row: LinkRow): OrgLink {
  return {
    id: row.id,
    orgId: row.orgId,
    tenantId: row.tenantId,
    status: row.status as OrgLink["status"],
    requestedBy: row.requestedBy,
    approvedByParish: row.approvedByParish,
    approvedByOrg: row.approvedByOrg,
    linkedAt: isoInstantOrNull(row.linkedAt),
    revokedAt: isoInstantOrNull(row.revokedAt),
  };
}

function toDeal(row: DealRow): Deal {
  return {
    id: row.id,
    organizationId: row.organizationId,
    planKeys: row.planKeys as Deal["planKeys"],
    parishLimit: row.parishLimit,
    priceTerms: row.priceTerms,
    validFrom: row.validFrom,
    validTo: row.validTo,
  };
}

/** The ctx actor's user id as a uuid; FORBIDDEN when anonymous. */
function actorUserId(ctx: Ctx): string {
  if (ctx.actor.userId === null || isAnonymous(ctx)) {
    throw new ContractError("FORBIDDEN", "This operation needs a signed-in user");
  }
  return requireUuid(ctx.actor.userId, "User");
}

export function dbOrganizations({ base, platform }: DbDeps): OrganizationRepo {
  /**
   * Runs `fn` for an organization ctx on the platform connection; every other scope — and an
   * anonymous actor — gets `empty` without a query.
   */
  const orgRead = <T>(
    ctx: Ctx,
    empty: T,
    fn: (tx: Tx, orgId: string) => Promise<T>,
  ): Promise<T> => {
    const scope = ctxScope(ctx);
    if (scope.kind !== "org" || isAnonymous(ctx)) return Promise.resolve(empty);
    return platform.run(ctx, (tx) => fn(tx, scope.orgId));
  };

  /** The connection that serves the ctx's side of a link: platform for an org, app for a parish. */
  const linkSide = (scope: CtxScope): DbAdapterBase => (scope.kind === "org" ? platform : base);

  /** The link `id` as seen from the ctx's side, locked for update; NOT_FOUND otherwise. */
  const lockLink = async (tx: Tx, scope: CtxScope, id: string): Promise<LinkRow> => {
    const uuid = requireUuid(id, "OrgLink");
    const side =
      scope.kind === "org"
        ? eq(orgLinks.orgId, scope.orgId)
        : scope.kind === "tenant"
          ? eq(orgLinks.tenantId, scope.tenantId)
          : undefined;
    if (side === undefined) return expectRow([], "OrgLink", id);
    return expectRow(
      await tx
        .select()
        .from(orgLinks)
        .where(and(eq(orgLinks.id, uuid), side))
        .for("update"),
      "OrgLink",
      id,
    );
  };

  const saveLink = async (tx: Tx, id: string, set: Partial<LinkRow>): Promise<OrgLink> =>
    toLink(
      expectRow(
        await tx.update(orgLinks).set(set).where(eq(orgLinks.id, id)).returning(),
        "OrgLink",
        id,
      ),
    );

  const assertOrganization = async (tx: Tx, id: string): Promise<string> => {
    const uuid = requireUuid(id, "Organization");
    expectRow(
      await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, uuid)),
      "Organization",
      id,
    );
    return uuid;
  };

  return {
    async current(ctx) {
      return orgRead<Organization | null>(ctx, null, async (tx, orgId) => {
        const row = (await tx.select().from(organizations).where(eq(organizations.id, orgId)))[0];
        return row === undefined ? null : toOrganization(row);
      });
    },
    async findBySlug(ctx, slug) {
      requirePlatform(ctx);
      return platform.run(ctx, async (tx) => {
        const row = (await tx.select().from(organizations).where(eq(organizations.slug, slug)))[0];
        return row === undefined ? null : toOrganization(row);
      });
    },
    async create(ctx, input) {
      requirePlatform(ctx);
      const data = parseInput(OrganizationInputSchema, input);
      // a slug clash is the unique constraint: CONFLICT (mapped by the base)
      return platform.run(ctx, async (tx) =>
        toOrganization(
          expectRow(await tx.insert(organizations).values(data).returning(), "Organization", "new"),
        ),
      );
    },

    async listMembers(ctx) {
      return orgRead<OrgMembership[]>(ctx, [], async (tx, orgId) => {
        const rows = await tx
          .select()
          .from(orgMemberships)
          .where(eq(orgMemberships.orgId, orgId))
          .orderBy(asc(orgMemberships.userId));
        return rows.map(toMember);
      });
    },
    async upsertMember(ctx, input) {
      const orgId = requireOrgId(ctx);
      const data = parseInput(OrgMembershipInputSchema, input);
      const parishScopes =
        data.parishScopes === null
          ? null
          : data.parishScopes.map((id) => {
              const uuid = asUuid(id);
              if (uuid === null) {
                throw validationError([{ path: ["parishScopes"], message: "Expected a uuid" }]);
              }
              return uuid;
            });
      const values = {
        roles: data.roles,
        categoryScopes: data.categoryScopes,
        parishScopes,
      };
      // an unknown user is the FK to `profiles`: NOT_FOUND (mapped by the base)
      return platform.run(ctx, async (tx) =>
        toMember(
          expectRow(
            await tx
              .insert(orgMemberships)
              .values({ ...values, orgId, userId: requireUuid(data.userId, "User") })
              .onConflictDoUpdate({
                target: [orgMemberships.orgId, orgMemberships.userId],
                set: values,
              })
              .returning(),
            "OrgMembership",
            data.userId,
          ),
        ),
      );
    },

    async listLinks(ctx) {
      const scope = ctxScope(ctx);
      if (isAnonymous(ctx) || scope.kind === "platform") return [];
      const where =
        scope.kind === "org"
          ? eq(orgLinks.orgId, scope.orgId)
          : eq(orgLinks.tenantId, scope.tenantId);
      return linkSide(scope).run(ctx, async (tx) => {
        const rows = await tx.select().from(orgLinks).where(where).orderBy(asc(orgLinks.id));
        return rows.map(toLink);
      });
    },
    async requestLink(ctx, target) {
      const scope = ctxScope(ctx);
      const userId = actorUserId(ctx);
      if (scope.kind === "platform") {
        throw new ContractError("CONTEXT", "Links are requested from a tenant or org context");
      }
      const orgId =
        scope.kind === "org"
          ? scope.orgId
          : requireUuid(parseInput(IdSchema, target.orgId), "Organization");
      const tenantId =
        scope.kind === "org"
          ? requireUuid(parseInput(IdSchema, target.tenantId), "Tenant")
          : scope.tenantId;
      // The requesting side counts as approved. An existing open link is the partial unique index
      // `org_links_open_link_key`: CONFLICT; an unknown organization or tenant is an FK: NOT_FOUND.
      return linkSide(scope).run(ctx, async (tx) =>
        toLink(
          expectRow(
            await tx
              .insert(orgLinks)
              .values({
                orgId,
                tenantId,
                status: "requested",
                requestedBy: userId,
                approvedByParish: scope.kind === "tenant" ? userId : null,
                approvedByOrg: scope.kind === "org" ? userId : null,
              })
              .returning(),
            "OrgLink",
            "new",
          ),
        ),
      );
    },
    async approveLink(ctx, linkId) {
      const scope = ctxScope(ctx);
      const userId = actorUserId(ctx);
      return linkSide(scope).run(ctx, async (tx) => {
        const link = await lockLink(tx, scope, linkId);
        if (link.status === "revoked") throw conflict("The link was revoked");
        const approvedByOrg =
          scope.kind === "org" ? (link.approvedByOrg ?? userId) : link.approvedByOrg;
        const approvedByParish =
          scope.kind === "org" ? link.approvedByParish : (link.approvedByParish ?? userId);
        const set: Partial<LinkRow> =
          scope.kind === "org" ? { approvedByOrg } : { approvedByParish };
        if (approvedByOrg !== null && approvedByParish !== null && link.status !== "active") {
          set.status = "active";
          set.linkedAt = sql`now()` as unknown as string;
        }
        return saveLink(tx, link.id, set);
      });
    },
    async revokeLink(ctx, linkId) {
      const scope = ctxScope(ctx);
      actorUserId(ctx);
      return linkSide(scope).run(ctx, async (tx) => {
        const link = await lockLink(tx, scope, linkId);
        if (link.status === "revoked") return toLink(link);
        return saveLink(tx, link.id, {
          status: "revoked",
          revokedAt: sql`now()` as unknown as string,
        });
      });
    },

    async listDelegations(ctx) {
      const scope = ctxScope(ctx);
      if (isAnonymous(ctx)) return [];
      const order = [asc(orgDelegations.tenantId), asc(orgDelegations.hrCategoryKey)] as const;
      if (scope.kind === "tenant") {
        return base.run(ctx, async (tx) => {
          const rows = await tx
            .select()
            .from(orgDelegations)
            .where(eq(orgDelegations.tenantId, scope.tenantId))
            .orderBy(...order);
          return rows.map(toDelegation);
        });
      }
      return orgRead<OrgDelegation[]>(ctx, [], async (tx, orgId) => {
        // only actively linked parishes (the policy says the same; a revoked link ends access)
        const rows = await tx
          .select()
          .from(orgDelegations)
          .where(
            and(
              eq(orgDelegations.orgId, orgId),
              sql`exists (select 1 from ${orgLinks} l where l.org_id = ${orgDelegations.orgId}
                and l.tenant_id = ${orgDelegations.tenantId} and l.status = 'active')`,
            ),
          )
          .orderBy(...order);
        return rows.map(toDelegation);
      });
    },
    async setDelegations(ctx, orgId, hrCategoryKeys) {
      const tenantId = requireTenantId(ctx);
      if (isAnonymous(ctx)) {
        throw new ContractError("FORBIDDEN", "Anonymous visitors cannot change data");
      }
      const org = requireUuid(orgId, "Organization");
      const rows = parseInput(
        OrgDelegationSchema.array(),
        [...new Set(hrCategoryKeys)].map((hrCategoryKey) => ({
          orgId: org,
          tenantId,
          hrCategoryKey,
        })),
      );
      // `organizations` is a platform table the app role cannot read: check it on the platform
      // connection (an unknown organization would otherwise only fail when a key is inserted)
      await platform.run(ctx, (tx) => assertOrganization(tx, org));
      return base.run(ctx, async (tx) => {
        await tx
          .delete(orgDelegations)
          .where(and(eq(orgDelegations.tenantId, tenantId), eq(orgDelegations.orgId, org)));
        if (rows.length > 0) await tx.insert(orgDelegations).values(rows);
        return rows;
      });
    },

    async listDeals(ctx) {
      return orgRead<Deal[]>(ctx, [], async (tx, orgId) => {
        const rows = await tx
          .select()
          .from(deals)
          .where(eq(deals.organizationId, orgId))
          .orderBy(asc(deals.validFrom), asc(deals.id));
        return rows.map(toDeal);
      });
    },
    async upsertDeal(ctx, organizationId, input) {
      requirePlatform(ctx);
      return platform.run(ctx, async (tx) => {
        const orgId = await assertOrganization(tx, organizationId);
        const { id, ...data } = parseInput(DealInputSchema, input);
        if (id === undefined) {
          const rows = await tx
            .insert(deals)
            .values({ ...data, organizationId: orgId })
            .returning();
          return toDeal(expectRow(rows, "Deal", "new"));
        }
        const rows = await tx
          .update(deals)
          .set(data)
          .where(and(eq(deals.id, requireUuid(id, "Deal")), eq(deals.organizationId, orgId)))
          .returning();
        return toDeal(expectRow(rows, "Deal", id));
      });
    },
    async listParishStatus(ctx) {
      return orgRead<ParishStatus[]>(ctx, [], async (tx, orgId) => {
        const links = await tx.select().from(orgLinks).where(eq(orgLinks.orgId, orgId));
        const linkStatus = (tenantId: string): OrgLink["status"] | null => {
          const own = links.filter((l) => l.tenantId === tenantId);
          const open = own.find((l) => l.status !== "revoked");
          if (open !== undefined) return open.status as OrgLink["status"];
          const latest = own.sort(
            (a, b) => Date.parse(b.revokedAt ?? "") - Date.parse(a.revokedAt ?? ""),
          )[0];
          return (latest?.status as OrgLink["status"] | undefined) ?? null;
        };
        const rows = await tx
          .select({
            id: tenants.id,
            name: tenants.name,
            slug: tenants.slug,
            launchedAt: tenants.launchedAt,
          })
          .from(tenants)
          .where(
            or(
              eq(tenants.organizationId, orgId),
              sql`exists (select 1 from ${orgLinks} l where l.org_id = ${orgId}
                and l.tenant_id = ${tenants.id})`,
            ),
          )
          .orderBy(asc(tenants.name), asc(tenants.id));
        return rows.map((t) => ({
          tenantId: t.id,
          name: t.name,
          slug: t.slug,
          launched: t.launchedAt !== null,
          linkStatus: linkStatus(t.id),
        }));
      });
    },
  };
}

function toDelegation(row: typeof orgDelegations.$inferSelect): OrgDelegation {
  return { orgId: row.orgId, tenantId: row.tenantId, hrCategoryKey: row.hrCategoryKey };
}
