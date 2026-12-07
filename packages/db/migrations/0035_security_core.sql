-- S1 D-30 / S3 D-28, D-29 [BE]: encryption keys, sensitive-read access log, request reference counter.
-- The tables/constraints below are `drizzle-kit generate`; everything after the generated part is
-- hand-written (SDD §4.2, §8.3):
--   * tenant_data_keys: per-tenant data keys, each wrapped (AES-256-GCM) under the platform master
--     key from the environment. SELECT/INSERT/UPDATE (UPDATE = rewrap under a new master key);
--     never DELETE: dropping a key would make its ciphertext unreadable.
--   * access_log: who read which request, when. APPEND-ONLY for the app role (SELECT + INSERT).
--   * request_sequences: gapless per-year reference counter (KER-2026-0042).
-- All three: tenant tables, RLS forced, canonical tenant_isolation policy for churchy_app.
-- down: migrations/down/0035_security_core.sql.
CREATE TABLE "access_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" uuid,
	"detail" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_log_tenant_id_id_key" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "access_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "request_sequences" (
	"tenant_id" uuid NOT NULL,
	"prefix" text NOT NULL,
	"year" smallint NOT NULL,
	"last_serial" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "request_sequences_pkey" PRIMARY KEY("tenant_id","prefix","year"),
	CONSTRAINT "request_sequences_last_serial_check" CHECK ("request_sequences"."last_serial" >= 0)
);
--> statement-breakpoint
ALTER TABLE "request_sequences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tenant_data_keys" (
	"tenant_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"wrapped_key" "bytea" NOT NULL,
	"kek_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"rewrapped_at" timestamp with time zone,
	CONSTRAINT "tenant_data_keys_pkey" PRIMARY KEY("tenant_id","version"),
	CONSTRAINT "tenant_data_keys_version_check" CHECK ("tenant_data_keys"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "tenant_data_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "access_log" ADD CONSTRAINT "access_log_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_sequences" ADD CONSTRAINT "request_sequences_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_data_keys" ADD CONSTRAINT "tenant_data_keys_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "access_log_tenant_id_idx" ON "access_log" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "access_log_tenant_id_at_idx" ON "access_log" USING btree ("tenant_id","at");--> statement-breakpoint
CREATE INDEX "access_log_entity_idx" ON "access_log" USING btree ("tenant_id","entity","entity_id");--> statement-breakpoint
CREATE INDEX "request_sequences_tenant_id_idx" ON "request_sequences" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "tenant_data_keys_tenant_id_idx" ON "tenant_data_keys" USING btree ("tenant_id");
--> statement-breakpoint
ALTER TABLE "tenant_data_keys" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON TABLE "tenant_data_keys" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "tenant_data_keys" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
--> statement-breakpoint
ALTER TABLE "access_log" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "access_log" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "access_log" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
--> statement-breakpoint
ALTER TABLE "request_sequences" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "request_sequences" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "request_sequences" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
