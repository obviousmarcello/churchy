-- Diocesan organizations and notification preferences in the database (slice S5 + rest of S4,
-- D-90 [BE]; SDD §4.2, §25.7, §26.1). Hand-written; the down migration is
-- migrations/down/0036_platform_orgs_prefs.sql.
--
-- The DB adapter's `organizations` and `notifications` repositories reach platform tables through
-- the platform role (churchy_platform), never through churchy_app. Until now that role could only
-- read `organizations`, `org_memberships` and `deals`, and could not touch `org_links`,
-- `org_delegations` or `notification_prefs` at all. Every new policy is keyed on the declared
-- context (transaction-local `app.tenant_id` / `app.org_id`, set by the adapter base from the Ctx),
-- except the two platform-operator writes (`organizations`, `deals`), which admit a statement only
-- when NO tenant or organization is declared (the platform ctx). No DELETE, no TRUNCATE.
-- The INSERT grants also list columns that only take their DEFAULT (id, timestamps): Drizzle names every
-- column in an INSERT and Postgres needs the privilege for each named column.
--   * organizations: INSERT (platform ctx).
--   * org_memberships: INSERT / UPDATE of roles and scopes of the declared organization.
--   * deals: INSERT / UPDATE (platform ctx; never the owning organization id).
--   * org_links: the declared organization's links: SELECT, request (INSERT as `requested`, approved
--     by the organization's side only) and UPDATE of the status columns. The parish side keeps using
--     churchy_app (`tenant_isolation`).
--   * org_delegations: SELECT of the declared organization's delegations of ACTIVELY linked parishes
--     (a revoked link removes access at once). The parish writes them through churchy_app.
--   * notification_prefs: SELECT / INSERT / UPDATE of the rows of users with an active membership in
--     the declared tenant (preferences are per user, not per church).
-- The policies call app.current_tenant_id() (USAGE on schema app and EXECUTE came with 0030).

-- organizations: created by the platform ctx only
GRANT INSERT ("id", "kind", "name", "slug", "denomination", "settings", "created_at", "updated_at") ON TABLE "organizations" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_insert" ON "organizations" AS PERMISSIVE FOR INSERT TO churchy_platform
  WITH CHECK (
    (SELECT app.current_tenant_id()) IS NULL
    AND (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')) IS NULL
  );
--> statement-breakpoint
-- org_memberships: the declared organization's members
GRANT INSERT ("org_id", "user_id", "roles", "category_scopes", "parish_scopes") ON TABLE "org_memberships" TO churchy_platform;
--> statement-breakpoint
GRANT UPDATE ("roles", "category_scopes", "parish_scopes") ON TABLE "org_memberships" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_insert" ON "org_memberships" AS PERMISSIVE FOR INSERT TO churchy_platform
  WITH CHECK ("org_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid));
--> statement-breakpoint
CREATE POLICY "platform_update" ON "org_memberships" AS PERMISSIVE FOR UPDATE TO churchy_platform
  USING ("org_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid))
  WITH CHECK ("org_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid));
--> statement-breakpoint
-- deals: written by the platform ctx only
GRANT INSERT ("id", "organization_id", "plan_keys", "parish_limit", "price_terms", "valid_from", "valid_to") ON TABLE "deals" TO churchy_platform;
--> statement-breakpoint
GRANT UPDATE ("plan_keys", "parish_limit", "price_terms", "valid_from", "valid_to") ON TABLE "deals" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_insert" ON "deals" AS PERMISSIVE FOR INSERT TO churchy_platform
  WITH CHECK (
    (SELECT app.current_tenant_id()) IS NULL
    AND (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')) IS NULL
  );
--> statement-breakpoint
CREATE POLICY "platform_update" ON "deals" AS PERMISSIVE FOR UPDATE TO churchy_platform
  USING (
    (SELECT app.current_tenant_id()) IS NULL
    AND (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')) IS NULL
  )
  WITH CHECK (
    (SELECT app.current_tenant_id()) IS NULL
    AND (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')) IS NULL
  );
--> statement-breakpoint
-- org_links: the declared organization's side of a link
GRANT SELECT ON TABLE "org_links" TO churchy_platform;
--> statement-breakpoint
GRANT INSERT ("id", "org_id", "tenant_id", "status", "requested_by", "approved_by_parish", "approved_by_org", "linked_at", "revoked_at") ON TABLE "org_links" TO churchy_platform;
--> statement-breakpoint
GRANT UPDATE ("status", "approved_by_org", "linked_at", "revoked_at") ON TABLE "org_links" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "org_links" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING ("org_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid));
--> statement-breakpoint
CREATE POLICY "platform_insert" ON "org_links" AS PERMISSIVE FOR INSERT TO churchy_platform
  WITH CHECK (
    "org_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid)
    AND "status" = 'requested' AND "approved_by_parish" IS NULL AND "approved_by_org" IS NOT NULL
    AND "linked_at" IS NULL AND "revoked_at" IS NULL
  );
--> statement-breakpoint
CREATE POLICY "platform_update" ON "org_links" AS PERMISSIVE FOR UPDATE TO churchy_platform
  USING ("org_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid))
  WITH CHECK ("org_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid));
--> statement-breakpoint
-- org_delegations: read by the organization, for actively linked parishes only
GRANT SELECT ON TABLE "org_delegations" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "org_delegations" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING (
    "org_id" = (SELECT nullif(pg_catalog.current_setting('app.org_id', true), '')::uuid)
    AND EXISTS (
      SELECT 1 FROM public.org_links l
      WHERE l.org_id = "org_delegations"."org_id" AND l.tenant_id = "org_delegations"."tenant_id"
        AND l.status = 'active'
    )
  );
--> statement-breakpoint
-- notification_prefs: per-user preferences, reachable for members of the declared tenant
GRANT SELECT ON TABLE "notification_prefs" TO churchy_platform;
--> statement-breakpoint
GRANT INSERT ("user_id", "kind", "channels", "digest") ON TABLE "notification_prefs" TO churchy_platform;
--> statement-breakpoint
GRANT UPDATE ("channels", "digest") ON TABLE "notification_prefs" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "notification_prefs" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING (EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = "notification_prefs"."user_id" AND m.tenant_id = (SELECT app.current_tenant_id())
  ));
--> statement-breakpoint
CREATE POLICY "platform_insert" ON "notification_prefs" AS PERMISSIVE FOR INSERT TO churchy_platform
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = "notification_prefs"."user_id" AND m.tenant_id = (SELECT app.current_tenant_id())
  ));
--> statement-breakpoint
CREATE POLICY "platform_update" ON "notification_prefs" AS PERMISSIVE FOR UPDATE TO churchy_platform
  USING (EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = "notification_prefs"."user_id" AND m.tenant_id = (SELECT app.current_tenant_id())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = "notification_prefs"."user_id" AND m.tenant_id = (SELECT app.current_tenant_id())
  ));
