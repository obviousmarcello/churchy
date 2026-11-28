-- Down of 0029_site_build_public: removes the counters and the anonymous-draft columns (anonymous drafts are deleted first).
ALTER TABLE "site_build_quota" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "site_build_quota";
--> statement-breakpoint
DELETE FROM "site_drafts" WHERE "created_by" IS NULL;
--> statement-breakpoint
ALTER TABLE "site_drafts" DROP CONSTRAINT IF EXISTS "site_drafts_owner_check";
--> statement-breakpoint
DROP INDEX IF EXISTS "site_drafts_public_token_hash_key";
--> statement-breakpoint
ALTER TABLE "site_drafts" DROP COLUMN IF EXISTS "public_token_hash";
--> statement-breakpoint
ALTER TABLE "site_drafts" ALTER COLUMN "created_by" SET NOT NULL;
