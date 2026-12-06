-- Down of 0030_platform_tenant_billing: back to the 0025/0026 platform role (no UPDATE, no billing access).
DROP POLICY IF EXISTS "platform_read" ON "invoices";
--> statement-breakpoint
REVOKE ALL ON TABLE "invoices" FROM churchy_platform;
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_update" ON "subscriptions";
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_insert" ON "subscriptions";
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_read" ON "subscriptions";
--> statement-breakpoint
REVOKE ALL ON TABLE "subscriptions" FROM churchy_platform;
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_update" ON "billing_accounts";
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_insert" ON "billing_accounts";
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_read" ON "billing_accounts";
--> statement-breakpoint
REVOKE ALL ON TABLE "billing_accounts" FROM churchy_platform;
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_update" ON "tenants";
--> statement-breakpoint
REVOKE UPDATE ON TABLE "tenants" FROM churchy_platform;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app.current_tenant_id() FROM churchy_platform;
--> statement-breakpoint
REVOKE USAGE ON SCHEMA app FROM churchy_platform;
