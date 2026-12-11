-- Stored outgoing messages (D-54, SDD §4.4, §26): table `outbox`. The notify service appends an
-- email or push per recipient; `not_before` holds a message back until quiet hours end (07:00
-- Europe/Budapest). The table, constraints and indexes are `drizzle-kit generate`; hand-written
-- after them (SDD §4.2): tenant table, RLS forced, canonical `tenant_isolation` policy and DML
-- grant for churchy_app. Params are short scalars only (no HR/pastoral content, D-54 AC4).
-- down: migrations/down/0040_outbox.sql.
CREATE TABLE "outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"channel" text NOT NULL,
	"template" text NOT NULL,
	"recipient" jsonb NOT NULL,
	"params" jsonb DEFAULT '{}' NOT NULL,
	"not_before" timestamp with time zone,
	CONSTRAINT "outbox_tenant_id_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "outbox_channel_check" CHECK ("outbox"."channel" in ('email', 'push'))
);
--> statement-breakpoint
ALTER TABLE "outbox" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "outbox_tenant_id_idx" ON "outbox" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "outbox_tenant_id_at_idx" ON "outbox" USING btree ("tenant_id","at");--> statement-breakpoint
ALTER TABLE "outbox" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "outbox" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "outbox" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
