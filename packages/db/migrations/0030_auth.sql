CREATE TABLE "auth_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "auth_recovery_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth_recovery_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "auth_recovery_codes" ADD CONSTRAINT "auth_recovery_codes_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auth_attempts_key_at_idx" ON "auth_attempts" USING btree ("key","attempted_at");--> statement-breakpoint
CREATE INDEX "auth_recovery_codes_user_id_idx" ON "auth_recovery_codes" USING btree ("user_id");--> statement-breakpoint
-- D-04 sign-in (SDD §13). Platform tables, used through churchy_platform only; RLS forced. The
-- other roles (churchy_app, churchy_music, Supabase anon/authenticated) get no grant and no policy.
ALTER TABLE "auth_attempts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "auth_recovery_codes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON TABLE "auth_attempts" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "auth_attempts" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING (true);
--> statement-breakpoint
CREATE POLICY "platform_insert" ON "auth_attempts" AS PERMISSIVE FOR INSERT TO churchy_platform
  WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "platform_delete" ON "auth_attempts" AS PERMISSIVE FOR DELETE TO churchy_platform
  USING (true);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "auth_recovery_codes" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "auth_recovery_codes" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING (true);
--> statement-breakpoint
CREATE POLICY "platform_insert" ON "auth_recovery_codes" AS PERMISSIVE FOR INSERT TO churchy_platform
  WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "platform_update" ON "auth_recovery_codes" AS PERMISSIVE FOR UPDATE TO churchy_platform
  USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "platform_delete" ON "auth_recovery_codes" AS PERMISSIVE FOR DELETE TO churchy_platform
  USING (true);
--> statement-breakpoint
-- Session resolution happens before any tenant context exists, so the platform role reads the
-- signed-in user's OWN memberships: only the columns an actor needs, only rows whose user_id is the
-- `app.auth_user_id` the sign-in layer sets for the transaction (unset: no row at all).
GRANT SELECT ("tenant_id", "user_id", "role", "ws_roles", "group_ids", "team_ids", "room_ids", "active") ON TABLE "memberships" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_session_lookup" ON "memberships" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING ("user_id" = nullif(current_setting('app.auth_user_id', true), '')::uuid);
--> statement-breakpoint
-- The sign-in layer mirrors the MFA state and last sign-in on the user's own profile row only.
GRANT UPDATE ON TABLE "profiles" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_update" ON "profiles" AS PERMISSIVE FOR UPDATE TO churchy_platform
  USING ("id" = nullif(current_setting('app.auth_user_id', true), '')::uuid)
  WITH CHECK ("id" = nullif(current_setting('app.auth_user_id', true), '')::uuid);
--> statement-breakpoint
-- Rate limit (D-04 AC: the 6th attempt within the window is refused): a sliding window per key,
-- counted and recorded atomically (transaction-scoped advisory lock per key). Expired rows of the
-- key are deleted on the way; about 1 call in 100 also sweeps everything older than a day.
-- SECURITY INVOKER: runs with the caller's (churchy_platform's) grants and policies.
CREATE FUNCTION public.auth_rate_limit_take(p_key text, p_limit integer, p_window_seconds integer)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path = public, pg_temp
AS $$
DECLARE
  used integer;
BEGIN
  IF p_key IS NULL OR length(p_key) = 0 OR length(p_key) > 512 OR p_limit < 1 OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'auth_rate_limit_take: invalid arguments';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_key, 0));
  DELETE FROM auth_attempts
    WHERE key = p_key AND attempted_at <= clock_timestamp() - make_interval(secs => p_window_seconds);
  IF random() < 0.01 THEN
    DELETE FROM auth_attempts WHERE attempted_at < clock_timestamp() - interval '1 day';
  END IF;
  SELECT count(*) INTO used FROM auth_attempts WHERE key = p_key;
  IF used >= p_limit THEN
    RETURN false;
  END IF;
  INSERT INTO auth_attempts (key, attempted_at) VALUES (p_key, clock_timestamp());
  RETURN true;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.auth_rate_limit_take(text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.auth_rate_limit_take(text, integer, integer) TO churchy_platform;
--> statement-breakpoint
-- Supabase also grants EXECUTE to its PostgREST roles through default privileges (see 0024).
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.auth_rate_limit_take(text, integer, integer) FROM %I', r);
    END IF;
  END LOOP;
END $$;
