-- Down of 0035_security_core: drops the encryption key, access log and request counter tables.
DROP POLICY IF EXISTS "tenant_isolation" ON "tenant_data_keys";
--> statement-breakpoint
REVOKE ALL ON TABLE "tenant_data_keys" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "tenant_data_keys" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "tenant_data_keys" CASCADE;
--> statement-breakpoint
DROP POLICY IF EXISTS "tenant_isolation" ON "access_log";
--> statement-breakpoint
REVOKE ALL ON TABLE "access_log" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "access_log" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "access_log" CASCADE;
--> statement-breakpoint
DROP POLICY IF EXISTS "tenant_isolation" ON "request_sequences";
--> statement-breakpoint
REVOKE ALL ON TABLE "request_sequences" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "request_sequences" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "request_sequences" CASCADE;
