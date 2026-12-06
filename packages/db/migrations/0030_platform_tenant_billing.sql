-- Church settings, plan and billing in the database (owner decision 2026-12-06; SDD §4.2, §19, §20.1).
-- Hand-written (`drizzle-kit generate --custom`); the down migration is migrations/down/0030_platform_tenant_billing.sql.
--
-- The DB adapter's `tenants` and `billing` repositories reach platform tables (tenants, plans, deals,
-- billing_accounts, subscriptions, invoices) through the platform role, never through churchy_app.
-- Until now that role could only read these and INSERT a fresh church. It now also UPDATEs the
-- tenant's own settings and keeps the church's billing rows, but ONLY inside a declared context:
-- every write policy is keyed on the transaction-local `app.tenant_id` / `app.org_id` that the
-- adapter base sets from the Ctx (`withContext`), exactly like churchy_app's tenant_isolation. A
-- statement without a context touches 0 rows; a context names one church (or one organization).
--   * tenants: UPDATE of name, denomination, status, site_config (module switches live in it),
--     plan_key, ws_tier, launched_at, updated_at on the declared tenant's row. Not slug,
--     organization_id, id or created_at.
--   * billing_accounts: SELECT (not barion_token_ref), INSERT and UPDATE of the declared owner's account.
--   * subscriptions: SELECT, INSERT, UPDATE (plan_key, status, current_period_end) of that account.
--   * invoices: SELECT of that account's invoices.
-- No DELETE, no TRUNCATE, no SECURITY DEFINER function. The policies call app.current_tenant_id(),
-- so the role gets USAGE on schema app and EXECUTE on that one reader function.
GRANT USAGE ON SCHEMA app TO churchy_platform;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_tenant_id() TO churchy_platform;
--> statement-breakpoint
GRANT UPDATE ("name", "denomination", "status", "site_config", "plan_key", "ws_tier", "launched_at", "updated_at") ON TABLE "tenants" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_update" ON "tenants" AS PERMISSIVE FOR UPDATE TO churchy_platform
  USING ("id" = (SELECT app.current_tenant_id()))
  WITH CHECK ("id" = (SELECT app.current_tenant_id()));
--> statement-breakpoint
GRANT SELECT ("id", "owner_type", "owner_id", "name", "tax_number", "address", "email", "payment_method", "created_at", "updated_at") ON TABLE "billing_accounts" TO churchy_platform;
--> statement-breakpoint
GRANT INSERT ("owner_type", "owner_id", "name", "tax_number", "address", "email", "payment_method") ON TABLE "billing_accounts" TO churchy_platform;
--> statement-breakpoint
GRANT UPDATE ("name", "tax_number", "address", "email", "payment_method", "updated_at") ON TABLE "billing_accounts" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "billing_accounts" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING (
    ("owner_type" = 'tenant' AND "owner_id" = (SELECT app.current_tenant_id()))
    OR ("owner_type" = 'organization' AND "owner_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid))
  );
--> statement-breakpoint
CREATE POLICY "platform_insert" ON "billing_accounts" AS PERMISSIVE FOR INSERT TO churchy_platform
  WITH CHECK (
    ("owner_type" = 'tenant' AND "owner_id" = (SELECT app.current_tenant_id()))
    OR ("owner_type" = 'organization' AND "owner_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid))
  );
--> statement-breakpoint
CREATE POLICY "platform_update" ON "billing_accounts" AS PERMISSIVE FOR UPDATE TO churchy_platform
  USING (
    ("owner_type" = 'tenant' AND "owner_id" = (SELECT app.current_tenant_id()))
    OR ("owner_type" = 'organization' AND "owner_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid))
  )
  WITH CHECK (
    ("owner_type" = 'tenant' AND "owner_id" = (SELECT app.current_tenant_id()))
    OR ("owner_type" = 'organization' AND "owner_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid))
  );
--> statement-breakpoint
-- A subscription or invoice is visible/writable when its billing account is: the EXISTS subquery is
-- itself filtered by the declared-owner policies above.
GRANT SELECT ON TABLE "subscriptions" TO churchy_platform;
--> statement-breakpoint
GRANT INSERT ("billing_account_id", "plan_key", "tenant_id", "quantity", "period", "status", "current_period_end", "deal_id") ON TABLE "subscriptions" TO churchy_platform;
--> statement-breakpoint
GRANT UPDATE ("plan_key", "status", "current_period_end") ON TABLE "subscriptions" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "subscriptions" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING (EXISTS (SELECT 1 FROM public.billing_accounts a WHERE a.id = "billing_account_id"));
--> statement-breakpoint
-- A church's subscription names that church (or none); a deal reference is for organization accounts only.
CREATE POLICY "platform_insert" ON "subscriptions" AS PERMISSIVE FOR INSERT TO churchy_platform
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.billing_accounts a WHERE a.id = "billing_account_id")
    AND ("tenant_id" IS NULL OR "tenant_id" = (SELECT app.current_tenant_id())
         OR (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')) IS NOT NULL)
    AND ("deal_id" IS NULL OR (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')) IS NOT NULL)
  );
--> statement-breakpoint
CREATE POLICY "platform_update" ON "subscriptions" AS PERMISSIVE FOR UPDATE TO churchy_platform
  USING (EXISTS (SELECT 1 FROM public.billing_accounts a WHERE a.id = "billing_account_id"))
  WITH CHECK (EXISTS (SELECT 1 FROM public.billing_accounts a WHERE a.id = "billing_account_id"));
--> statement-breakpoint
GRANT SELECT ON TABLE "invoices" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "invoices" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING (EXISTS (SELECT 1 FROM public.billing_accounts a WHERE a.id = "billing_account_id"));
