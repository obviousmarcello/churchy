-- Down of 0033_site_content_be: drops the contact tables and restores the 0001 foreign-key actions.
DROP POLICY IF EXISTS "tenant_isolation" ON "contact_messages";
--> statement-breakpoint
REVOKE ALL ON TABLE "contact_messages" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "contact_messages" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "contact_messages" CASCADE;
--> statement-breakpoint
DROP POLICY IF EXISTS "tenant_isolation" ON "contact_sequences";
--> statement-breakpoint
REVOKE ALL ON TABLE "contact_sequences" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "contact_sequences" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "contact_sequences" CASCADE;
--> statement-breakpoint
ALTER TABLE "service_exceptions" DROP CONSTRAINT "service_exceptions_rule_id_fkey";
--> statement-breakpoint
ALTER TABLE "service_exceptions" ADD CONSTRAINT "service_exceptions_rule_id_fkey" FOREIGN KEY ("tenant_id","rule_id") REFERENCES "public"."service_rules"("tenant_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_occurrences" DROP CONSTRAINT "service_occurrences_rule_id_fkey";
--> statement-breakpoint
ALTER TABLE "service_occurrences" ADD CONSTRAINT "service_occurrences_rule_id_fkey" FOREIGN KEY ("tenant_id","rule_id") REFERENCES "public"."service_rules"("tenant_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_occurrences" DROP CONSTRAINT "service_occurrences_exception_id_fkey";
--> statement-breakpoint
ALTER TABLE "service_occurrences" ADD CONSTRAINT "service_occurrences_exception_id_fkey" FOREIGN KEY ("tenant_id","exception_id") REFERENCES "public"."service_exceptions"("tenant_id","id") ON DELETE no action ON UPDATE no action;
