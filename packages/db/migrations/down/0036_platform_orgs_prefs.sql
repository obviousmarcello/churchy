-- Down of 0036_platform_orgs_prefs: back to the 0030 platform role.
DROP POLICY IF EXISTS "platform_update" ON "notification_prefs";
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_insert" ON "notification_prefs";
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_read" ON "notification_prefs";
--> statement-breakpoint
REVOKE ALL ON TABLE "notification_prefs" FROM churchy_platform;
--> statement-breakpoint
REVOKE INSERT ("user_id", "kind", "channels", "digest") ON TABLE "notification_prefs" FROM churchy_platform;
--> statement-breakpoint
REVOKE UPDATE ("channels", "digest") ON TABLE "notification_prefs" FROM churchy_platform;
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_read" ON "org_delegations";
--> statement-breakpoint
REVOKE ALL ON TABLE "org_delegations" FROM churchy_platform;
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_update" ON "org_links";
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_insert" ON "org_links";
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_read" ON "org_links";
--> statement-breakpoint
REVOKE ALL ON TABLE "org_links" FROM churchy_platform;
--> statement-breakpoint
REVOKE INSERT ("id", "org_id", "tenant_id", "status", "requested_by", "approved_by_parish", "approved_by_org", "linked_at", "revoked_at") ON TABLE "org_links" FROM churchy_platform;
--> statement-breakpoint
REVOKE UPDATE ("status", "approved_by_org", "linked_at", "revoked_at") ON TABLE "org_links" FROM churchy_platform;
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_update" ON "deals";
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_insert" ON "deals";
--> statement-breakpoint
REVOKE INSERT ("id", "organization_id", "plan_keys", "parish_limit", "price_terms", "valid_from", "valid_to") ON TABLE "deals" FROM churchy_platform;
--> statement-breakpoint
REVOKE UPDATE ("plan_keys", "parish_limit", "price_terms", "valid_from", "valid_to") ON TABLE "deals" FROM churchy_platform;
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_update" ON "org_memberships";
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_insert" ON "org_memberships";
--> statement-breakpoint
REVOKE INSERT ("org_id", "user_id", "roles", "category_scopes", "parish_scopes") ON TABLE "org_memberships" FROM churchy_platform;
--> statement-breakpoint
REVOKE UPDATE ("roles", "category_scopes", "parish_scopes") ON TABLE "org_memberships" FROM churchy_platform;
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_insert" ON "organizations";
--> statement-breakpoint
REVOKE INSERT ("id", "kind", "name", "slug", "denomination", "settings", "created_at", "updated_at") ON TABLE "organizations" FROM churchy_platform;
