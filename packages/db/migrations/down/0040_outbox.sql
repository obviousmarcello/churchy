-- Down of 0040_outbox: drops the stored outbox table.
DROP POLICY IF EXISTS "tenant_isolation" ON "outbox";
--> statement-breakpoint
REVOKE ALL ON TABLE "outbox" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "outbox" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "outbox" CASCADE;
