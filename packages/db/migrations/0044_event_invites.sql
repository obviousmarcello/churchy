-- Invitations, RSVP, reminder offsets and personal iCal feeds of unified events (D-59, SDD §22.2):
-- tables `event_invitations`, `event_reminders` and `event_feeds`. The tables, constraints and
-- indexes are `drizzle-kit generate` output; hand-written after them (SDD §4.2): tenant tables,
-- RLS forced, the canonical `tenant_isolation` policy and DML grants for churchy_app.
-- Feed tokens are stored as SHA-256 only (`event_feeds.token_hash`); the link is shown once.
-- down: migrations/down/0044_event_invites.sql.
CREATE TABLE "event_invitations" (
	"tenant_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"team_id" uuid,
	"response" text DEFAULT 'pending' NOT NULL,
	"responded_at" timestamp with time zone,
	"invited_by_person_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_invitations_tenant_id_event_id_person_id_pk" PRIMARY KEY("tenant_id","event_id","person_id"),
	CONSTRAINT "event_invitations_response_check" CHECK ("event_invitations"."response" in ('pending', 'yes', 'no', 'maybe'))
);
--> statement-breakpoint
ALTER TABLE "event_invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "event_reminders" (
	"tenant_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"offset_minutes" integer NOT NULL,
	CONSTRAINT "event_reminders_tenant_id_event_id_offset_minutes_pk" PRIMARY KEY("tenant_id","event_id","offset_minutes"),
	CONSTRAINT "event_reminders_offset_minutes_check" CHECK ("event_reminders"."offset_minutes" between 5 and 43200)
);
--> statement-breakpoint
ALTER TABLE "event_reminders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "event_feeds" (
	"tenant_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"hide_details" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"rotated_at" timestamp with time zone,
	CONSTRAINT "event_feeds_tenant_id_person_id_pk" PRIMARY KEY("tenant_id","person_id"),
	CONSTRAINT "event_feeds_token_hash_key" UNIQUE("token_hash"),
	CONSTRAINT "event_feeds_token_hash_check" CHECK ("event_feeds"."token_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "event_feeds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_event_id_fkey" FOREIGN KEY ("tenant_id","event_id") REFERENCES "public"."events"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_person_id_fkey" FOREIGN KEY ("tenant_id","person_id") REFERENCES "public"."people"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_reminders" ADD CONSTRAINT "event_reminders_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_reminders" ADD CONSTRAINT "event_reminders_event_id_fkey" FOREIGN KEY ("tenant_id","event_id") REFERENCES "public"."events"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_feeds" ADD CONSTRAINT "event_feeds_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_feeds" ADD CONSTRAINT "event_feeds_person_id_fkey" FOREIGN KEY ("tenant_id","person_id") REFERENCES "public"."people"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_invitations_tenant_id_idx" ON "event_invitations" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "event_invitations_person_id_idx" ON "event_invitations" USING btree ("tenant_id","person_id");--> statement-breakpoint
CREATE INDEX "event_reminders_tenant_id_idx" ON "event_reminders" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "event_feeds_tenant_id_idx" ON "event_feeds" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "event_invitations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "event_reminders" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "event_feeds" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "event_invitations" TO churchy_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "event_reminders" TO churchy_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "event_feeds" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "event_invitations" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "event_reminders" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "event_feeds" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
