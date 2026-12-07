-- Internal documents library (D-79, SDD §20.4) and internal notice board (D-80, SDD §20): tables
-- `doc_folders`, `doc_files`, `board_posts`, `board_receipts` (slice S6/S7 [BE], D-90). The tables,
-- constraints and indexes are `drizzle-kit generate`; the two hand-written deviations and
-- everything after the generated part are SDD §4.2:
--   * `board_posts.author_person_id` is detached (SET NULL on that column only) when the person
--     is deleted: the post stays, the tenant column of the composite key must not be nulled.
--   * Search: trigram indexes over the accent-folded title and extracted PDF text, so the
--     adapter's `lower(public.hu_unaccent(col)) like '%word%'` (every word must occur) is indexed.
--   * All four tables: tenant tables, RLS forced, canonical `tenant_isolation` policy and full
--     DML grant for churchy_app. The audience of a folder or post (roles, teams) is NOT an RLS
--     predicate yet: the database session knows the tenant, not the actor (SDD §4.4); the
--     repositories take the readable folder ids from the server's `can()` and `board.view`.
-- down: migrations/down/0038_docs_board.sql.
CREATE TYPE "public"."board_post_status" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."doc_category" AS ENUM('policy', 'job_description', 'template', 'other');--> statement-breakpoint
CREATE TABLE "board_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"title" text COLLATE "hu-HU-x-icu" NOT NULL,
	"body" jsonb NOT NULL,
	"audience_everyone" boolean DEFAULT false NOT NULL,
	"audience_roles" "workspace_role"[] DEFAULT '{}' NOT NULL,
	"audience_team_ids" uuid[] DEFAULT '{}' NOT NULL,
	"requires_confirmation" boolean DEFAULT false NOT NULL,
	"status" "board_post_status" DEFAULT 'draft' NOT NULL,
	"author_person_id" uuid,
	"published_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_posts_tenant_id_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "board_posts_status_check" CHECK (("board_posts"."status" = 'draft') = ("board_posts"."published_at" is null))
);
--> statement-breakpoint
ALTER TABLE "board_posts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "board_receipts" (
	"tenant_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "board_receipts_post_id_person_id_pk" PRIMARY KEY("post_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "board_receipts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "doc_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"folder_id" uuid NOT NULL,
	"title" text COLLATE "hu-HU-x-icu" NOT NULL,
	"category" "doc_category" DEFAULT 'other' NOT NULL,
	"media_id" uuid NOT NULL,
	"filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"bytes" integer NOT NULL,
	"search_text" text DEFAULT '' NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "doc_files_tenant_id_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "doc_files_bytes_check" CHECK ("doc_files"."bytes" >= 0)
);
--> statement-breakpoint
ALTER TABLE "doc_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "doc_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text COLLATE "hu-HU-x-icu" NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"access_everyone" boolean DEFAULT true NOT NULL,
	"access_roles" "workspace_role"[] DEFAULT '{}' NOT NULL,
	"access_team_ids" uuid[] DEFAULT '{}' NOT NULL,
	"restricted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "doc_folders_tenant_id_id_key" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "doc_folders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "board_posts" ADD CONSTRAINT "board_posts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_posts" ADD CONSTRAINT "board_posts_author_person_id_fkey" FOREIGN KEY ("tenant_id","author_person_id") REFERENCES "public"."people"("tenant_id","id") ON DELETE SET NULL ("author_person_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_receipts" ADD CONSTRAINT "board_receipts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_receipts" ADD CONSTRAINT "board_receipts_post_id_fkey" FOREIGN KEY ("tenant_id","post_id") REFERENCES "public"."board_posts"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_receipts" ADD CONSTRAINT "board_receipts_person_id_fkey" FOREIGN KEY ("tenant_id","person_id") REFERENCES "public"."people"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_files" ADD CONSTRAINT "doc_files_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_files" ADD CONSTRAINT "doc_files_uploaded_by_profiles_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_files" ADD CONSTRAINT "doc_files_folder_id_fkey" FOREIGN KEY ("tenant_id","folder_id") REFERENCES "public"."doc_folders"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_files" ADD CONSTRAINT "doc_files_media_id_fkey" FOREIGN KEY ("tenant_id","media_id") REFERENCES "public"."media"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_folders" ADD CONSTRAINT "doc_folders_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_posts_tenant_id_idx" ON "board_posts" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "board_posts_tenant_id_status_idx" ON "board_posts" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "board_receipts_tenant_id_idx" ON "board_receipts" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "board_receipts_person_id_idx" ON "board_receipts" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "doc_files_tenant_id_idx" ON "doc_files" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "doc_files_folder_id_idx" ON "doc_files" USING btree ("folder_id");--> statement-breakpoint
CREATE INDEX "doc_files_media_id_idx" ON "doc_files" USING btree ("media_id");--> statement-breakpoint
CREATE INDEX "doc_folders_tenant_id_idx" ON "doc_folders" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "doc_folders_tenant_id_name_key" ON "doc_folders" USING btree ("tenant_id",lower("name"));--> statement-breakpoint
CREATE INDEX "doc_files_title_trgm_idx" ON "doc_files" USING gin (lower(public.hu_unaccent("title")) extensions.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "doc_files_search_text_trgm_idx" ON "doc_files" USING gin (lower(public.hu_unaccent("search_text")) extensions.gin_trgm_ops);
--> statement-breakpoint
ALTER TABLE "doc_folders" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "doc_folders" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "doc_folders" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
--> statement-breakpoint
ALTER TABLE "doc_files" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "doc_files" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "doc_files" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
--> statement-breakpoint
ALTER TABLE "board_posts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "board_posts" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "board_posts" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
--> statement-breakpoint
ALTER TABLE "board_receipts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "board_receipts" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "board_receipts" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
