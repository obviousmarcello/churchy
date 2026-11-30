-- Down of 0030_auth: removes the sign-in tables, the rate-limit function and the platform role's
-- session-lookup grants on memberships and profiles.
DROP FUNCTION IF EXISTS public.auth_rate_limit_take(text, integer, integer);
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_update" ON "profiles";
--> statement-breakpoint
REVOKE UPDATE ON TABLE "profiles" FROM churchy_platform;
--> statement-breakpoint
DROP POLICY IF EXISTS "platform_session_lookup" ON "memberships";
--> statement-breakpoint
REVOKE SELECT ("tenant_id", "user_id", "role", "ws_roles", "group_ids", "team_ids", "room_ids", "active") ON TABLE "memberships" FROM churchy_platform;
--> statement-breakpoint
ALTER TABLE "auth_recovery_codes" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "auth_attempts" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE IF EXISTS "auth_recovery_codes";
--> statement-breakpoint
DROP TABLE IF EXISTS "auth_attempts";
