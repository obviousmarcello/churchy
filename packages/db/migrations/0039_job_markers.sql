-- Idempotency markers of background jobs (SDD §26): `job_markers`, unique per (tenant, key).
-- Tenant table: RLS forced, canonical `tenant_isolation` policy, DML grant for churchy_app (the
-- worker claims markers through the same adapter as the app, with a tenant ctx).
-- down: migrations/down/0039_job_markers.sql.
CREATE TABLE "job_markers" (
	"tenant_id" uuid NOT NULL,
	"key" text NOT NULL,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_markers_tenant_id_key_pk" PRIMARY KEY("tenant_id","key")
);
--> statement-breakpoint
ALTER TABLE "job_markers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "job_markers" ADD CONSTRAINT "job_markers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "job_markers_tenant_id_claimed_at_idx" ON "job_markers" USING btree ("tenant_id","claimed_at");--> statement-breakpoint
ALTER TABLE "job_markers" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "job_markers" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "job_markers" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
