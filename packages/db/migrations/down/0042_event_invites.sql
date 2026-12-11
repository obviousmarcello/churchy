-- Down of 0042_event_invites: drops the invitation, reminder and personal feed tables.
DROP POLICY IF EXISTS "tenant_isolation" ON "event_invitations";
--> statement-breakpoint
DROP POLICY IF EXISTS "tenant_isolation" ON "event_reminders";
--> statement-breakpoint
DROP POLICY IF EXISTS "tenant_isolation" ON "event_feeds";
--> statement-breakpoint
REVOKE ALL ON TABLE "event_invitations" FROM churchy_app;
--> statement-breakpoint
REVOKE ALL ON TABLE "event_reminders" FROM churchy_app;
--> statement-breakpoint
REVOKE ALL ON TABLE "event_feeds" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "event_invitations" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "event_reminders" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "event_feeds" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "event_feeds" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "event_reminders" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "event_invitations" CASCADE;
