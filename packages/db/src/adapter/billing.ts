/**
 * DB adapter of module `billing` (`BillingRepo`, SDD §19, §20.1), on the platform role.
 *
 * Plans, deals, billing accounts, subscriptions and invoices are platform tables: the tenant role
 * cannot read them (SDD §4.2). Reads and writes run as `churchy_platform` through the adapter base,
 * so the transaction carries the ctx's `app.tenant_id` / `app.org_id`; the policies of migration
 * 0030 admit only the declared owner's rows. `barion_token_ref` is never selected (no column grant).
 * The plan itself lives in `tenants.plan_key` / `ws_tier` (written through `tenants.update`);
 * `getEntitlementSources` reads it with the query shared with `apps/web/server/platform-db`.
 */
import {
  BillingAccountInputSchema,
  ContractError,
  PlanSchema,
  SubscriptionInputSchema,
  SubscriptionSchema,
  ctxScope,
  isAnonymous,
  parseInput,
  requireTenantId,
  type BillingAccount,
  type BillingRepo,
  type Ctx,
  type Invoice,
  type Plan,
  type Subscription,
} from "@churchy/contracts";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Tx } from "../client";
import { readEntitlementSources } from "../platform";
import { billingAccounts, invoices, plans, subscriptions } from "../schema";
import { expectRow, isoInstant, requireUuid } from "./base";
import { queryableOf, type DbDeps } from "./platform-base";

type Owner = { ownerType: BillingAccount["ownerType"]; ownerId: string };

/** Everything but `barion_token_ref`, which the platform role may not read. */
const accountColumns = {
  id: billingAccounts.id,
  ownerType: billingAccounts.ownerType,
  ownerId: billingAccounts.ownerId,
  name: billingAccounts.name,
  taxNumber: billingAccounts.taxNumber,
  address: billingAccounts.address,
  email: billingAccounts.email,
  paymentMethod: billingAccounts.paymentMethod,
} as const;

type AccountRow = {
  [K in keyof typeof accountColumns]: (typeof billingAccounts.$inferSelect)[K];
};
type SubscriptionRow = typeof subscriptions.$inferSelect;
type InvoiceRow = typeof invoices.$inferSelect;

// The pg enums are generated from the contract enums, but the driver types them as `string`.
const toAccount = (row: AccountRow): BillingAccount => ({
  ...row,
  ownerType: row.ownerType as BillingAccount["ownerType"],
  paymentMethod: row.paymentMethod as BillingAccount["paymentMethod"],
});

const toSubscription = (row: SubscriptionRow): Subscription => ({
  id: row.id,
  billingAccountId: row.billingAccountId,
  planKey: row.planKey as Subscription["planKey"],
  tenantId: row.tenantId,
  quantity: row.quantity,
  period: row.period as Subscription["period"],
  status: row.status as Subscription["status"],
  currentPeriodEnd: isoInstant(row.currentPeriodEnd),
  dealId: row.dealId,
});

const toInvoice = (row: InvoiceRow): Invoice => ({
  id: row.id,
  billingAccountId: row.billingAccountId,
  providerInvoiceId: row.providerInvoiceId,
  number: row.number,
  amount: row.amount,
  currency: "HUF",
  status: row.status as Invoice["status"],
  issuedAt: isoInstant(row.issuedAt),
  paidAt: row.paidAt === null ? null : isoInstant(row.paidAt),
  pdfUrl: row.pdfUrl,
});

/** The billing owner of a read; null when the ctx sees no billing data (anonymous, platform). */
function readOwner(ctx: Ctx): Owner | null {
  const scope = ctxScope(ctx);
  if (isAnonymous(ctx)) return null;
  if (scope.kind === "tenant") return { ownerType: "tenant", ownerId: scope.tenantId };
  if (scope.kind === "org") return { ownerType: "organization", ownerId: scope.orgId };
  return null;
}

/** The billing owner of a write: CONTEXT for a platform ctx, FORBIDDEN for anonymous visitors. */
function writeOwner(ctx: Ctx): Owner {
  const scope = ctxScope(ctx);
  if (scope.kind === "platform") {
    throw new ContractError("CONTEXT", "Billing needs a tenant or organization context");
  }
  if (ctx.actor.userId === null) {
    throw new ContractError("FORBIDDEN", "This operation needs a signed-in user");
  }
  return readOwner(ctx) as Owner;
}

const accountOf = async (tx: Tx, owner: Owner): Promise<AccountRow | null> =>
  (
    await tx
      .select(accountColumns)
      .from(billingAccounts)
      .where(
        and(
          eq(billingAccounts.ownerType, owner.ownerType),
          eq(billingAccounts.ownerId, owner.ownerId),
        ),
      )
      .orderBy(asc(billingAccounts.createdAt))
      .limit(1)
  )[0] ?? null;

const notFound = (entity: string, id?: string) =>
  new ContractError(
    "NOT_FOUND",
    id === undefined ? `${entity} not found` : `${entity} ${id} not found`,
    {
      details: { entity },
    },
  );

export function dbBilling({ platform }: DbDeps): BillingRepo {
  return {
    async listPlans(ctx) {
      return platform.run(ctx, async (tx): Promise<Plan[]> => {
        const rows = await tx.select().from(plans).orderBy(asc(plans.priceMonthly), asc(plans.key));
        return rows.map((row) => PlanSchema.parse(row));
      });
    },

    async getEntitlementSources(ctx) {
      const tenantId = requireTenantId(ctx);
      const sources = await platform.run(ctx, (tx) =>
        readEntitlementSources(queryableOf(tx), tenantId),
      );
      if (sources === null) throw notFound("Tenant", tenantId);
      return sources;
    },

    async getBillingAccount(ctx) {
      const owner = readOwner(ctx);
      if (owner === null) return null;
      return platform.run(ctx, async (tx) => {
        const row = await accountOf(tx, owner);
        return row === null ? null : toAccount(row);
      });
    },

    async upsertBillingAccount(ctx, input) {
      const owner = writeOwner(ctx);
      const data = parseInput(BillingAccountInputSchema, input);
      return platform.run(ctx, async (tx) => {
        const existing = await accountOf(tx, owner);
        const values = {
          name: data.name,
          taxNumber: data.taxNumber,
          address: data.address,
          email: data.email,
          paymentMethod: data.paymentMethod,
        };
        if (existing !== null) {
          const rows = await tx
            .update(billingAccounts)
            .set({ ...values, updatedAt: sql`now()` })
            .where(eq(billingAccounts.id, existing.id))
            .returning(accountColumns);
          return toAccount(expectRow(rows, "BillingAccount", owner.ownerId));
        }
        // Raw INSERT with an explicit column list: the role holds INSERT on these columns only, and
        // drizzle's insert would also name `id`, `created_at` and `barion_token_ref` (as DEFAULT).
        const created = await tx.execute<{ id: string }>(sql`
          insert into billing_accounts
            (owner_type, owner_id, name, tax_number, address, email, payment_method)
          values (${owner.ownerType}, ${owner.ownerId}, ${values.name}, ${values.taxNumber},
                  ${JSON.stringify(values.address)}::jsonb, ${values.email}, ${values.paymentMethod})
          returning id`);
        const id = created.rows[0]?.id;
        if (id === undefined) throw notFound("BillingAccount");
        const rows = await tx
          .select(accountColumns)
          .from(billingAccounts)
          .where(eq(billingAccounts.id, id));
        return toAccount(expectRow(rows, "BillingAccount", owner.ownerId));
      });
    },

    async listSubscriptions(ctx) {
      const owner = readOwner(ctx);
      if (owner === null) return [];
      return platform.run(ctx, async (tx) => {
        const account = await accountOf(tx, owner);
        if (account === null) return [];
        const rows = await tx
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.billingAccountId, account.id))
          .orderBy(asc(subscriptions.currentPeriodEnd), asc(subscriptions.id));
        return rows.map(toSubscription);
      });
    },

    async createSubscription(ctx, input) {
      const owner = writeOwner(ctx);
      const data = parseInput(SubscriptionInputSchema, input);
      return platform.run(ctx, async (tx) => {
        const account = await accountOf(tx, owner);
        if (account === null) throw notFound("BillingAccount");
        if (
          owner.ownerType === "tenant" &&
          data.tenantId !== null &&
          data.tenantId !== owner.ownerId
        ) {
          throw notFound("Tenant", data.tenantId);
        }
        // Raw INSERT with an explicit column list (the role has no INSERT on `id`; see above).
        const tenantId = data.tenantId === null ? null : requireUuid(data.tenantId, "Tenant");
        const dealId = data.dealId === null ? null : requireUuid(data.dealId, "Deal");
        const created = await tx.execute<{ id: string }>(sql`
          insert into subscriptions
            (billing_account_id, plan_key, tenant_id, quantity, period, status, current_period_end, deal_id)
          values (${account.id}, ${data.planKey}, ${tenantId}, ${data.quantity}, ${data.period},
                  ${data.status}, ${data.currentPeriodEnd}, ${dealId})
          returning id`);
        const id = created.rows[0]?.id;
        if (id === undefined) throw notFound("Subscription");
        const rows = await tx.select().from(subscriptions).where(eq(subscriptions.id, id));
        return toSubscription(expectRow(rows, "Subscription", "new"));
      });
    },

    async updateSubscription(ctx, id, patch) {
      const owner = writeOwner(ctx);
      const data = parseInput(
        SubscriptionSchema.pick({ status: true, currentPeriodEnd: true, planKey: true }).partial(),
        patch,
      );
      return platform.run(ctx, async (tx) => {
        const account = await accountOf(tx, owner);
        const uuid = requireUuid(id, "Subscription");
        if (account === null) throw notFound("Subscription", id);
        const where = and(
          eq(subscriptions.id, uuid),
          eq(subscriptions.billingAccountId, account.id),
        );
        const set = {
          ...(data.status !== undefined && { status: data.status }),
          ...(data.currentPeriodEnd !== undefined && { currentPeriodEnd: data.currentPeriodEnd }),
          ...(data.planKey !== undefined && { planKey: data.planKey }),
        };
        const rows =
          Object.keys(set).length === 0
            ? await tx.select().from(subscriptions).where(where)
            : await tx.update(subscriptions).set(set).where(where).returning();
        return toSubscription(expectRow(rows, "Subscription", id));
      });
    },

    async listInvoices(ctx) {
      const owner = readOwner(ctx);
      if (owner === null) return [];
      return platform.run(ctx, async (tx) => {
        const account = await accountOf(tx, owner);
        if (account === null) return [];
        const rows = await tx
          .select()
          .from(invoices)
          .where(eq(invoices.billingAccountId, account.id))
          .orderBy(desc(invoices.issuedAt));
        return rows.map(toInvoice);
      });
    },
  };
}
