/**
 * The inputs of `entitlements(tenant)` (SDD §19.1, §20.1) read through the platform role: the
 * church's website plan, its workspace add-on and the diocesan deal in force today. One
 * implementation for both consumers — `apps/web/server/platform-db` (`getEntitlementsRow`, the
 * request path of `entitlementsFor`) and the DB adapter's `billing.getEntitlementSources` — so the
 * two can never disagree about a church's plan.
 *
 * Plans, subscriptions and deals are platform tables the tenant role cannot read (SDD §4.2); the
 * caller passes a connection of the platform role. Pure SQL + Zod: no connection handling here.
 */
import { PlanSchema, type EntitlementSources } from "@churchy/contracts";

/** The slice of a `pg` pool/client (or a transaction) this module needs. */
export interface EntitlementsQueryable {
  query<R = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<{ readonly rows: R[] }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The entitlement sources of a church. `null` when the tenant (or its plan) does not exist or the
 * id is not a uuid. Only `entitlements()` interprets the result.
 */
export async function readEntitlementSources(
  source: EntitlementsQueryable,
  tenantId: string,
): Promise<EntitlementSources | null> {
  if (!UUID.test(tenantId)) return null;
  const tenant = (
    await source.query<{ plan_key: string; ws_tier: string; organization_id: string | null }>(
      "select plan_key::text as plan_key, ws_tier::text as ws_tier, organization_id from tenants where id = $1",
      [tenantId],
    )
  ).rows[0];
  if (!tenant) return null;

  const keys =
    tenant.ws_tier === "none" ? [tenant.plan_key] : [tenant.plan_key, `ws_${tenant.ws_tier}`];
  const planRows = (
    await source.query<{
      key: string;
      name: string;
      kind: string;
      price_monthly: number;
      price_yearly: number;
      entitlements: unknown;
    }>(
      `select key::text as key, name, kind::text as kind, price_monthly, price_yearly, entitlements
       from plans where key::text = any($1::text[])`,
      [keys],
    )
  ).rows;
  const plan = (key: string) => {
    const row = planRows.find((p) => p.key === key);
    return row
      ? PlanSchema.parse({
          key: row.key,
          name: row.name,
          kind: row.kind,
          priceMonthly: row.price_monthly,
          priceYearly: row.price_yearly,
          entitlements: row.entitlements,
        })
      : null;
  };
  const websitePlan = plan(tenant.plan_key);
  if (websitePlan === null) return null;
  const workspacePlan = tenant.ws_tier === "none" ? null : plan(`ws_${tenant.ws_tier}`);

  let deal: EntitlementSources["deal"] = null;
  if (tenant.organization_id !== null) {
    const row = (
      await source.query<{
        id: string;
        plan_keys: string[];
        valid_from: string;
        valid_to: string | null;
      }>(
        `select id, plan_keys::text[] as plan_keys, to_char(valid_from, 'YYYY-MM-DD') as valid_from,
                to_char(valid_to, 'YYYY-MM-DD') as valid_to
         from deals
         where organization_id = $1
           and valid_from <= (now() at time zone 'Europe/Budapest')::date
           and (valid_to is null or valid_to >= (now() at time zone 'Europe/Budapest')::date)
         order by valid_from desc limit 1`,
        [tenant.organization_id],
      )
    ).rows[0];
    if (row) {
      deal = {
        id: row.id,
        planKeys: row.plan_keys as EntitlementSources["websitePlan"]["key"][],
        validFrom: row.valid_from,
        validTo: row.valid_to,
      };
    }
  }
  return { websitePlan, workspacePlan, deal };
}
