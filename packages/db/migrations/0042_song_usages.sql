-- Song usages (D-68 AC4, SDD §24.2): table `song_usages`, written when a plan is locked (one row per
-- distinct song of the plan, dated by the service) and read by the usage reports (D-70). The table,
-- constraints and indexes are `drizzle-kit generate`; hand-written after them (SDD §4.2): tenant
-- table, RLS forced, canonical `tenant_isolation` policy and DML grant for churchy_app.
-- down: migrations/down/0042_song_usages.sql.
CREATE TABLE "song_usages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"song_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"occurrence_date" date NOT NULL,
	"arrangement_id" uuid,
	CONSTRAINT "song_usages_tenant_id_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "song_usages_tenant_id_plan_id_song_id_key" UNIQUE("tenant_id","plan_id","song_id")
);
--> statement-breakpoint
ALTER TABLE "song_usages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "song_usages" ADD CONSTRAINT "song_usages_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_usages" ADD CONSTRAINT "song_usages_plan_id_fkey" FOREIGN KEY ("tenant_id","plan_id") REFERENCES "public"."service_plans"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_usages" ADD CONSTRAINT "song_usages_song_id_fkey" FOREIGN KEY ("tenant_id","song_id") REFERENCES "public"."songs"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_usages" ADD CONSTRAINT "song_usages_arrangement_id_fkey" FOREIGN KEY ("tenant_id","arrangement_id") REFERENCES "public"."arrangements"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "song_usages_tenant_id_idx" ON "song_usages" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "song_usages_tenant_id_occurrence_date_idx" ON "song_usages" USING btree ("tenant_id","occurrence_date");--> statement-breakpoint
CREATE INDEX "song_usages_song_id_idx" ON "song_usages" USING btree ("song_id");--> statement-breakpoint
ALTER TABLE "song_usages" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "song_usages" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "song_usages" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
