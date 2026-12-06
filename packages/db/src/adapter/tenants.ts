/**
 * DB adapter of module `tenants` (`TenantRepo`, SDD §5, §8.2, §20.1).
 *
 * Two connections (see `platform-base.ts`):
 * - the **platform role** serves the `tenants` table itself — the church, its stored SiteConfig
 *   overrides (module switches: `siteConfig.modules` / `siteConfig.workspaceModules`), plan and
 *   workspace tier, host resolution and church creation. `tenants` is a platform table that
 *   `churchy_app` cannot read; migration 0030 lets the platform role UPDATE the declared tenant's
 *   row only (policy keyed on `app.tenant_id`);
 * - `churchy_app` serves the tenant tables `domains` and `redirects` (`tenant_isolation`).
 */
import {
  ContractError,
  DomainInputSchema,
  DomainSchema,
  RedirectInputSchema,
  SiteConfigOverridesSchema,
  TenantCreateInputSchema,
  TenantUpdateInputSchema,
  ctxScope,
  huCollator,
  isAnonymous,
  parseInput,
  requirePlatform,
  type Domain,
  type HostResolution,
  type Redirect,
  type Tenant,
  type TenantRepo,
  type TenantSummary,
} from "@churchy/contracts";
import { and, eq, ne, sql } from "drizzle-orm";
import type { Tx } from "../client";
import { domains, redirects, tenants } from "../schema";
import { expectRow, isoInstant, isoInstantOrNull, requireUuid } from "./base";
import type { DbDeps } from "./platform-base";

type TenantRow = typeof tenants.$inferSelect;
type DomainRow = typeof domains.$inferSelect;
type RedirectRow = typeof redirects.$inferSelect;

function toTenant(row: TenantRow): Tenant {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    denomination: row.denomination as Tenant["denomination"],
    status: row.status as Tenant["status"],
    siteConfig: row.siteConfig,
    planKey: row.planKey,
    wsTier: row.wsTier as Tenant["wsTier"],
    organizationId: row.organizationId,
    launchedAt: isoInstantOrNull(row.launchedAt),
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

function toDomain(row: DomainRow): Domain {
  return {
    id: row.id,
    tenantId: row.tenantId,
    hostname: row.hostname,
    isPrimary: row.isPrimary,
    verifiedAt: isoInstantOrNull(row.verifiedAt),
    tlsStatus: row.tlsStatus as Domain["tlsStatus"],
    createdAt: isoInstant(row.createdAt),
  };
}

function toRedirect(row: RedirectRow): Redirect {
  return {
    tenantId: row.tenantId,
    fromPath: row.fromPath,
    toPath: row.toPath,
    code: row.code === 302 ? 302 : 301,
  };
}

/** The verified primary host name of a church, if it has one (`platform_host_lookup` columns only). */
async function primaryHostname(tx: Tx, tenantId: string): Promise<string | null> {
  const rows = await tx
    .select({ hostname: domains.hostname })
    .from(domains)
    .where(
      and(
        eq(domains.tenantId, tenantId),
        eq(domains.isPrimary, true),
        sql`${domains.verifiedAt} is not null`,
      ),
    )
    .limit(1);
  return rows[0]?.hostname ?? null;
}

async function resolution(tx: Tx, row: { id: string; slug: string }): Promise<HostResolution> {
  return { tenantId: row.id, slug: row.slug, primaryHostname: await primaryHostname(tx, row.id) };
}

export function dbTenants({ base, platform }: DbDeps): TenantRepo {
  const domainOf = async (tx: Tx, tenantId: string, id: string): Promise<DomainRow> =>
    expectRow(
      await tx
        .select()
        .from(domains)
        .where(and(eq(domains.tenantId, tenantId), eq(domains.id, requireUuid(id, "Domain")))),
      "Domain",
      id,
    );

  return {
    current(ctx) {
      return platform.read(ctx, null, async (tx, tenantId) => {
        const rows = await tx.select().from(tenants).where(eq(tenants.id, tenantId));
        return rows[0] === undefined ? null : toTenant(rows[0]);
      });
    },

    async findBySlug(ctx, slug) {
      requirePlatform(ctx);
      return platform.run(ctx, async (tx) => {
        const row = (
          await tx
            .select({ id: tenants.id, slug: tenants.slug })
            .from(tenants)
            .where(eq(tenants.slug, slug))
        )[0];
        return row === undefined ? null : resolution(tx, row);
      });
    },

    async listAll(ctx) {
      requirePlatform(ctx);
      if (isAnonymous(ctx)) {
        throw new ContractError("FORBIDDEN", "Listing all churches needs a signed-in operator");
      }
      // Platform role: `platform_read` on tenants is unconditional (0025), so no policy change is
      // needed. Only summary columns are selected; the site configuration never leaves the DB here.
      const rows = await platform.run(ctx, (tx) =>
        tx
          .select({
            id: tenants.id,
            slug: tenants.slug,
            name: tenants.name,
            denomination: tenants.denomination,
            status: tenants.status,
            planKey: tenants.planKey,
            wsTier: tenants.wsTier,
            launchedAt: tenants.launchedAt,
          })
          .from(tenants),
      );
      return rows
        .map((row): TenantSummary => ({
          id: row.id,
          slug: row.slug,
          name: row.name,
          denomination: row.denomination as Tenant["denomination"],
          status: row.status as Tenant["status"],
          planKey: row.planKey,
          wsTier: row.wsTier as Tenant["wsTier"],
          launchedAt: isoInstantOrNull(row.launchedAt),
        }))
        .sort((a, b) => huCollator.compare(a.name, b.name) || a.slug.localeCompare(b.slug));
    },

    async findByHostname(ctx, hostname) {
      requirePlatform(ctx);
      return platform.run(ctx, async (tx) => {
        const domain = (
          await tx
            .select({ tenantId: domains.tenantId })
            .from(domains)
            .where(
              and(
                sql`lower(${domains.hostname}) = ${hostname.toLowerCase()}`,
                sql`${domains.verifiedAt} is not null`,
              ),
            )
            .limit(1)
        )[0];
        if (domain === undefined) return null;
        const row = (
          await tx
            .select({ id: tenants.id, slug: tenants.slug })
            .from(tenants)
            .where(eq(tenants.id, domain.tenantId))
        )[0];
        return row === undefined ? null : resolution(tx, row);
      });
    },

    async create(ctx, input) {
      const scope = ctxScope(ctx);
      if (scope.kind === "tenant") {
        throw new ContractError("CONTEXT", "Tenants are created from a platform or org context");
      }
      const data = parseInput(TenantCreateInputSchema, input);
      // The platform role inserts free, unlaunched churches only (policy platform_insert, 0025).
      // Paid or diocesan provisioning belongs to the commercial slice (D-88 / D-89).
      if (scope.kind === "org" || data.planKey !== "ingyenes" || data.organizationId !== null) {
        throw new ContractError(
          "FORBIDDEN",
          "The DB adapter creates free-plan churches from a platform context only",
        );
      }
      return platform.run(ctx, async (tx) => {
        const rows = await tx
          .insert(tenants)
          .values({
            slug: data.slug,
            name: data.name,
            denomination: data.denomination,
            siteConfig: data.siteConfig,
          })
          .returning();
        return toTenant(expectRow(rows, "Tenant", data.slug));
      });
    },

    update(ctx, input) {
      return platform.write(ctx, async (tx, tenantId) => {
        const patch = parseInput(TenantUpdateInputSchema, input);
        const rows = await tx
          .update(tenants)
          .set({
            ...(patch.name !== undefined && { name: patch.name }),
            ...(patch.denomination !== undefined && { denomination: patch.denomination }),
            ...(patch.status !== undefined && { status: patch.status }),
            ...(patch.planKey !== undefined && {
              planKey: patch.planKey as TenantRow["planKey"],
            }),
            ...(patch.wsTier !== undefined && { wsTier: patch.wsTier }),
            ...(patch.launchedAt !== undefined && { launchedAt: patch.launchedAt }),
            updatedAt: sql`now()`,
          })
          .where(eq(tenants.id, tenantId))
          .returning();
        return toTenant(expectRow(rows, "Tenant", tenantId));
      });
    },

    updateSiteConfig(ctx, overrides) {
      return platform.write(ctx, async (tx, tenantId) => {
        const siteConfig = parseInput(SiteConfigOverridesSchema, overrides);
        const rows = await tx
          .update(tenants)
          .set({ siteConfig, updatedAt: sql`now()` })
          .where(eq(tenants.id, tenantId))
          .returning();
        return toTenant(expectRow(rows, "Tenant", tenantId));
      });
    },

    async listDomains(ctx) {
      return base.read(ctx, [], async (tx, tenantId) =>
        (await tx.select().from(domains).where(eq(domains.tenantId, tenantId))).map(toDomain),
      );
    },

    addDomain(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { hostname } = parseInput(DomainInputSchema, input);
        const rows = await tx.insert(domains).values({ tenantId, hostname }).returning();
        return toDomain(expectRow(rows, "Domain", hostname));
      });
    },

    updateDomain(ctx, id, patch) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(
          DomainSchema.pick({ verifiedAt: true, tlsStatus: true }).partial(),
          patch,
        );
        const current = await domainOf(tx, tenantId, id);
        const set = {
          ...(data.verifiedAt !== undefined && { verifiedAt: data.verifiedAt }),
          ...(data.tlsStatus !== undefined && { tlsStatus: data.tlsStatus }),
        };
        if (Object.keys(set).length === 0) return toDomain(current);
        const rows = await tx
          .update(domains)
          .set(set)
          .where(and(eq(domains.tenantId, tenantId), eq(domains.id, current.id)))
          .returning();
        return toDomain(expectRow(rows, "Domain", id));
      });
    },

    setPrimaryDomain(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const current = await domainOf(tx, tenantId, id);
        // One primary per tenant (partial unique index): demote the others first.
        await tx
          .update(domains)
          .set({ isPrimary: false })
          .where(and(eq(domains.tenantId, tenantId), ne(domains.id, current.id)));
        await tx
          .update(domains)
          .set({ isPrimary: true })
          .where(and(eq(domains.tenantId, tenantId), eq(domains.id, current.id)));
      });
    },

    removeDomain(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const rows = await tx
          .delete(domains)
          .where(and(eq(domains.tenantId, tenantId), eq(domains.id, requireUuid(id, "Domain"))))
          .returning({ id: domains.id });
        expectRow(rows, "Domain", id);
      });
    },

    findRedirect(ctx, fromPath) {
      return base.read(ctx, null, async (tx, tenantId) => {
        const rows = await tx
          .select()
          .from(redirects)
          .where(and(eq(redirects.tenantId, tenantId), eq(redirects.fromPath, fromPath)));
        return rows[0] === undefined ? null : toRedirect(rows[0]);
      });
    },

    upsertRedirect(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const data = parseInput(RedirectInputSchema, input);
        const rows = await tx
          .insert(redirects)
          .values({ tenantId, fromPath: data.fromPath, toPath: data.toPath, code: data.code })
          .onConflictDoUpdate({
            target: [redirects.tenantId, redirects.fromPath],
            set: { toPath: data.toPath, code: data.code },
          })
          .returning();
        return toRedirect(expectRow(rows, "Redirect", data.fromPath));
      });
    },
  };
}
