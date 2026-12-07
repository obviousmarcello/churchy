-- Down of 0038_docs_board: drops the documents library and notice board tables and enums.
DROP POLICY IF EXISTS "tenant_isolation" ON "board_receipts";
--> statement-breakpoint
REVOKE ALL ON TABLE "board_receipts" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "board_receipts" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "board_receipts" CASCADE;
--> statement-breakpoint
DROP POLICY IF EXISTS "tenant_isolation" ON "board_posts";
--> statement-breakpoint
REVOKE ALL ON TABLE "board_posts" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "board_posts" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "board_posts" CASCADE;
--> statement-breakpoint
DROP POLICY IF EXISTS "tenant_isolation" ON "doc_files";
--> statement-breakpoint
REVOKE ALL ON TABLE "doc_files" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "doc_files" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "doc_files" CASCADE;
--> statement-breakpoint
DROP POLICY IF EXISTS "tenant_isolation" ON "doc_folders";
--> statement-breakpoint
REVOKE ALL ON TABLE "doc_folders" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "doc_folders" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "doc_folders" CASCADE;
--> statement-breakpoint
DROP TYPE IF EXISTS "public"."doc_category";
--> statement-breakpoint
DROP TYPE IF EXISTS "public"."board_post_status";
