-- Down of 0037_hr_diocesan_branch: removes the diocesan HR branch and the anonymous access codes.
DROP POLICY IF EXISTS "org_hr_audit" ON "access_log";
--> statement-breakpoint
DROP POLICY IF EXISTS "org_linked_read" ON "absences";
--> statement-breakpoint
DROP POLICY IF EXISTS "org_delegated_insert" ON "hr_approvals";
--> statement-breakpoint
DROP POLICY IF EXISTS "org_delegated_read" ON "hr_approvals";
--> statement-breakpoint
DROP POLICY IF EXISTS "org_delegated_insert" ON "hr_ticket_messages";
--> statement-breakpoint
DROP POLICY IF EXISTS "org_delegated_read" ON "hr_ticket_messages";
--> statement-breakpoint
DROP POLICY IF EXISTS "org_delegated_update" ON "hr_tickets";
--> statement-breakpoint
DROP POLICY IF EXISTS "org_delegated_read" ON "hr_tickets";
--> statement-breakpoint
DROP POLICY IF EXISTS "org_delegated" ON "hr_categories";
--> statement-breakpoint
DROP POLICY IF EXISTS "org_active_delegations" ON "org_delegations";
--> statement-breakpoint
DROP POLICY IF EXISTS "org_active_links" ON "org_links";
--> statement-breakpoint
DROP POLICY IF EXISTS "tenant_isolation" ON "hr_anonymous_codes";
--> statement-breakpoint
REVOKE ALL ON TABLE "hr_anonymous_codes" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "hr_anonymous_codes" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "hr_anonymous_codes" CASCADE;
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.current_org_id();
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_read" ON "workday_calendar";
--> statement-breakpoint
REVOKE ALL ON TABLE "workday_calendar" FROM churchy_platform;
