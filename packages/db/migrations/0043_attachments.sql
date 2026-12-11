-- Workspace attachments storage and takedown (D-65, SDD §24.5): table `attachment_takedowns` (a
-- content hash that was taken down; `attachments.create` refuses it) and the private Storage bucket
-- `ws-attachments` for the files, reached with a server-minted tenant JWT whose role claim is
-- `churchy_attachments` (like 0028_site_media). Table SQL is `drizzle-kit generate` output, the RLS
-- and storage parts are hand-written (SDD §4.2). Down: migrations/down/0043_attachments.sql.
--   * churchy_attachments: NOLOGIN, NOINHERIT, no SUPERUSER/BYPASSRLS, NO grant on any public table.
--   * storage.objects: SELECT/INSERT/DELETE (no UPDATE: an object is never overwritten) only for
--     bucket `ws-attachments`, key `t/<claim tenant>/ws/attachments/<uuid>`. The storage part runs
--     only where the `storage` schema exists (Supabase); plain Postgres gets the role and nothing else.
CREATE TABLE "attachment_takedowns" (
	"tenant_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	"reason" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attachment_takedowns_tenant_id_content_hash_pk" PRIMARY KEY("tenant_id","content_hash")
);
--> statement-breakpoint
ALTER TABLE "attachment_takedowns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "attachment_takedowns" ADD CONSTRAINT "attachment_takedowns_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachment_takedowns_tenant_id_idx" ON "attachment_takedowns" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "attachment_takedowns" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "attachment_takedowns" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "attachment_takedowns" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'churchy_attachments') THEN
    CREATE ROLE churchy_attachments NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  ELSE
    ALTER ROLE churchy_attachments NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticator') THEN
    GRANT churchy_attachments TO authenticator;
  END IF;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO churchy_attachments;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_tenant_id() TO churchy_attachments;
--> statement-breakpoint
DO $$
BEGIN
  IF pg_catalog.to_regclass('storage.objects') IS NOT NULL AND pg_catalog.to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      VALUES ('ws-attachments', 'ws-attachments', false, 26214400, NULL)
      ON CONFLICT (id) DO NOTHING;
    GRANT USAGE ON SCHEMA storage TO churchy_attachments;
    GRANT SELECT, INSERT, DELETE ON storage.objects TO churchy_attachments;
    GRANT SELECT ON storage.buckets TO churchy_attachments;
    CREATE POLICY ws_attachments_select ON storage.objects AS PERMISSIVE FOR SELECT TO churchy_attachments
      USING (bucket_id = 'ws-attachments'
        AND (storage.foldername(name))[1] = 't'
        AND (storage.foldername(name))[2] = (SELECT app.current_tenant_id())::text
        AND (storage.foldername(name))[3] = 'ws'
        AND (storage.foldername(name))[4] = 'attachments'
        AND name ~ '^t/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ws/attachments/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
    CREATE POLICY ws_attachments_insert ON storage.objects AS PERMISSIVE FOR INSERT TO churchy_attachments
      WITH CHECK (bucket_id = 'ws-attachments'
        AND (storage.foldername(name))[1] = 't'
        AND (storage.foldername(name))[2] = (SELECT app.current_tenant_id())::text
        AND (storage.foldername(name))[3] = 'ws'
        AND (storage.foldername(name))[4] = 'attachments'
        AND name ~ '^t/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ws/attachments/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
    CREATE POLICY ws_attachments_delete ON storage.objects AS PERMISSIVE FOR DELETE TO churchy_attachments
      USING (bucket_id = 'ws-attachments'
        AND (storage.foldername(name))[1] = 't'
        AND (storage.foldername(name))[2] = (SELECT app.current_tenant_id())::text
        AND (storage.foldername(name))[3] = 'ws'
        AND (storage.foldername(name))[4] = 'attachments'
        AND name ~ '^t/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ws/attachments/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
    CREATE POLICY ws_attachments_buckets_read ON storage.buckets AS PERMISSIVE FOR SELECT TO churchy_attachments
      USING (id = 'ws-attachments');
  END IF;
END
$$;
