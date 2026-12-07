-- Down of 0032_platform_operators.
DO $$
BEGIN
  IF to_regclass('auth.users') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS churchy_on_auth_user_created ON auth.users;
  END IF;
END
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.handle_new_auth_user();
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_read" ON "memberships";
--> statement-breakpoint
REVOKE SELECT ON TABLE "memberships" FROM churchy_platform;
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_read" ON "platform_operators";
--> statement-breakpoint
ALTER TABLE "platform_operators" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "platform_operators";
