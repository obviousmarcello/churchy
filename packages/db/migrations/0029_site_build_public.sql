CREATE TABLE "site_build_quota" (
	"scope" text NOT NULL,
	"day" date NOT NULL,
	"builds" integer DEFAULT 0 NOT NULL,
	"spent_usd" numeric(10, 4) DEFAULT '0' NOT NULL,
	"active_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_build_quota_scope_day_pk" PRIMARY KEY("scope","day")
);
--> statement-breakpoint
ALTER TABLE "site_build_quota" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "site_drafts" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "site_drafts" ADD COLUMN "public_token_hash" text;--> statement-breakpoint
CREATE INDEX "site_build_quota_day_idx" ON "site_build_quota" USING btree ("day");--> statement-breakpoint
CREATE UNIQUE INDEX "site_drafts_public_token_hash_key" ON "site_drafts" USING btree ("public_token_hash");--> statement-breakpoint
ALTER TABLE "site_drafts" ADD CONSTRAINT "site_drafts_owner_check" CHECK ("site_drafts"."created_by" is not null or "site_drafts"."public_token_hash" is not null);--> statement-breakpoint
-- Public site builder (landing page paste-URL box): anonymous drafts (no operator, an unguessable token whose
-- sha256 is stored) and the atomic abuse/cost counters. Platform role only; no other role has a grant.
ALTER TABLE "site_build_quota" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "site_build_quota" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "site_build_quota" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING (true);
--> statement-breakpoint
CREATE POLICY "platform_insert" ON "site_build_quota" AS PERMISSIVE FOR INSERT TO churchy_platform
  WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "platform_update" ON "site_build_quota" AS PERMISSIVE FOR UPDATE TO churchy_platform
  USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "platform_delete" ON "site_build_quota" AS PERMISSIVE FOR DELETE TO churchy_platform
  USING (true);
