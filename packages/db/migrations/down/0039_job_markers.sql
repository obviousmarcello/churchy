-- Down of 0039_job_markers: drops the job markers table.
DROP POLICY IF EXISTS "tenant_isolation" ON "job_markers";
--> statement-breakpoint
REVOKE ALL ON TABLE "job_markers" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "job_markers" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "job_markers" CASCADE;
