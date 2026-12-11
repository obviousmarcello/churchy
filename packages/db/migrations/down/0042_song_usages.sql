-- Down of 0042_song_usages: drops the song usages table.
DROP POLICY IF EXISTS "tenant_isolation" ON "song_usages";
--> statement-breakpoint
REVOKE ALL ON TABLE "song_usages" FROM churchy_app;
--> statement-breakpoint
ALTER TABLE "song_usages" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "song_usages" CASCADE;
