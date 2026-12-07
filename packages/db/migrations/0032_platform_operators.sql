CREATE TABLE "platform_operators" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "platform_operators" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_operators" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_operators" ADD CONSTRAINT "platform_operators_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Real sign-in (SDD §10, §13). Hand-extended after `drizzle-kit generate`; down: migrations/down/0032_platform_operators.sql.
--
-- platform_operators: platform-only, read by the platform role (the session resolver asks "is this
-- Supabase user an operator?"). No grant to churchy_app / churchy_music / anon / authenticated. Rows
-- are inserted by hand (SQL) by whoever runs the deployment; there is no self-service.
GRANT SELECT ON TABLE "platform_operators" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "platform_operators" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING (true);
--> statement-breakpoint
-- The session resolver also finds the signed-in person's active church membership before it knows
-- the church (the tenant context comes FROM the membership). So the platform role may read the
-- columns of ACTIVE `memberships` rows that decide the actor, nothing else (it already may INSERT one).
GRANT SELECT ("tenant_id", "user_id", "role", "group_ids", "ws_roles", "team_ids", "room_ids", "hr_category_ids", "active") ON TABLE "memberships" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "memberships" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING ("active");
--> statement-breakpoint
-- A Supabase Auth user (created by an admin invitation, never by self-signup) gets its profile row.
-- The function runs as the migration role (it must write `profiles` from the auth schema's context);
-- nobody has EXECUTE, it is only reachable as a trigger. The trigger exists only where `auth.users`
-- does: on a plain Postgres without the auth stub the migration still applies.
CREATE SCHEMA IF NOT EXISTS app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.handle_new_auth_user()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  insert into public.profiles (id, email, name)
  values (new.id, coalesce(new.email, ''), coalesce(nullif(split_part(coalesce(new.email, ''), '@', 1), ''), '-'))
  on conflict (id) do nothing;
  return new;
end;
$function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.handle_new_auth_user() FROM PUBLIC;
--> statement-breakpoint
DO $$
DECLARE r text;
BEGIN
  IF to_regclass('auth.users') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS churchy_on_auth_user_created ON auth.users;
    CREATE TRIGGER churchy_on_auth_user_created AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION app.handle_new_auth_user();
  END IF;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION app.handle_new_auth_user() FROM %I', r);
    END IF;
  END LOOP;
END
$$;
