-- S2 website content BE (D-90): contact form outbox + counter (D-12), and FK actions of the schedule
-- tables. Tables/constraints below are `drizzle-kit generate`; everything after the generated part is
-- hand-written:
--   * contact_messages / contact_sequences: tenant tables, RLS forced, canonical tenant_isolation
--     policy + grant to churchy_app (the visitor's message is stored only as ciphertext, D-30).
--   * service_exceptions.rule_id: ON DELETE CASCADE (generated) — an exception of a deleted rule is
--     meaningless (modify/cancel of that rule).
--   * service_occurrences.rule_id / exception_id: ON DELETE SET NULL (column) — an occurrence is a
--     materialized service with a stable id (assignments, bookings refer to it) and must outlive
--     the rule or exception it came from. Drizzle cannot express the column list (as in 0007).
CREATE TABLE "contact_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"payload_enc" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	"purge_after" timestamp with time zone DEFAULT now() + interval '30 days' NOT NULL,
	CONSTRAINT "contact_messages_tenant_id_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "contact_messages_tenant_id_reference_key" UNIQUE("tenant_id","reference")
);
--> statement-breakpoint
ALTER TABLE "contact_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contact_sequences" (
	"tenant_id" uuid NOT NULL,
	"year" smallint NOT NULL,
	"last_serial" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "contact_sequences_pkey" PRIMARY KEY("tenant_id","year"),
	CONSTRAINT "contact_sequences_last_serial_check" CHECK ("contact_sequences"."last_serial" >= 0)
);
--> statement-breakpoint
ALTER TABLE "contact_sequences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "service_exceptions" DROP CONSTRAINT "service_exceptions_rule_id_fkey";
--> statement-breakpoint
ALTER TABLE "contact_messages" ADD CONSTRAINT "contact_messages_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_sequences" ADD CONSTRAINT "contact_sequences_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_messages_tenant_id_idx" ON "contact_messages" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "contact_messages_purge_after_idx" ON "contact_messages" USING btree ("purge_after");--> statement-breakpoint
CREATE INDEX "contact_sequences_tenant_id_idx" ON "contact_sequences" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "service_exceptions" ADD CONSTRAINT "service_exceptions_rule_id_fkey" FOREIGN KEY ("tenant_id","rule_id") REFERENCES "public"."service_rules"("tenant_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_occurrences" DROP CONSTRAINT "service_occurrences_rule_id_fkey";
--> statement-breakpoint
ALTER TABLE "service_occurrences" ADD CONSTRAINT "service_occurrences_rule_id_fkey" FOREIGN KEY (tenant_id, "rule_id") REFERENCES "service_rules" (tenant_id, "id") ON DELETE SET NULL ("rule_id");
--> statement-breakpoint
ALTER TABLE "service_occurrences" DROP CONSTRAINT "service_occurrences_exception_id_fkey";
--> statement-breakpoint
ALTER TABLE "service_occurrences" ADD CONSTRAINT "service_occurrences_exception_id_fkey" FOREIGN KEY (tenant_id, "exception_id") REFERENCES "service_exceptions" (tenant_id, "id") ON DELETE SET NULL ("exception_id");
--> statement-breakpoint
ALTER TABLE "contact_messages" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "contact_messages" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "contact_messages" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
--> statement-breakpoint
ALTER TABLE "contact_sequences" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "contact_sequences" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "contact_sequences" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
