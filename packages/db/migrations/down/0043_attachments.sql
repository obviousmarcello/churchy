-- Down of 0043_attachments: storage policies/grants (where the storage schema exists), the role and the takedown table.
-- The bucket and its objects are NOT deleted (data): empty and remove it in Storage if wanted.
DO $$
BEGIN
  IF pg_catalog.to_regclass('storage.objects') IS NOT NULL AND pg_catalog.to_regclass('storage.buckets') IS NOT NULL THEN
    DROP POLICY IF EXISTS ws_attachments_buckets_read ON storage.buckets;
    DROP POLICY IF EXISTS ws_attachments_delete ON storage.objects;
    DROP POLICY IF EXISTS ws_attachments_insert ON storage.objects;
    DROP POLICY IF EXISTS ws_attachments_select ON storage.objects;
    REVOKE ALL ON storage.buckets FROM churchy_attachments;
    REVOKE ALL ON storage.objects FROM churchy_attachments;
    REVOKE USAGE ON SCHEMA storage FROM churchy_attachments;
  END IF;
END
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app.current_tenant_id() FROM churchy_attachments;
--> statement-breakpoint
REVOKE USAGE ON SCHEMA app FROM churchy_attachments;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticator') THEN
    REVOKE churchy_attachments FROM authenticator;
  END IF;
END
$$;
--> statement-breakpoint
DROP ROLE IF EXISTS churchy_attachments;
--> statement-breakpoint
DROP POLICY IF EXISTS "tenant_isolation" ON "attachment_takedowns";
--> statement-breakpoint
REVOKE ALL ON TABLE "attachment_takedowns" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "attachment_takedowns" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "attachment_takedowns" CASCADE;
