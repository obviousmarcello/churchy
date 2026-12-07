CREATE TABLE "hr_anonymous_codes" (
	"tenant_id" uuid NOT NULL,
	"ticket_id" uuid PRIMARY KEY NOT NULL,
	"salt" "bytea" NOT NULL,
	"hash" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hr_anonymous_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "hr_anonymous_codes" ADD CONSTRAINT "hr_anonymous_codes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_anonymous_codes" ADD CONSTRAINT "hr_anonymous_codes_ticket_id_fkey" FOREIGN KEY ("tenant_id","ticket_id") REFERENCES "public"."hr_tickets"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hr_anonymous_codes_tenant_id_idx" ON "hr_anonymous_codes" USING btree ("tenant_id");
--> statement-breakpoint
-- S6 HR & diocese (D-71 … D-74, D-84, D-85 [BE]; SDD §4.2, §25.4, §25.7). Hand-written below the
-- generated `hr_anonymous_codes` table; the down migration is migrations/down/0037_hr_diocesan_branch.sql.
--   * hr_anonymous_codes: salted scrypt hash of the one-time access code of an anonymous ticket
--     (tenant table, canonical tenant_isolation policy, NO diocesan branch).
--   * app.current_org_id(): the diocese of the current transaction (`app.org_id`); like
--     app.current_tenant_id() it raises when a tenant is declared as well, so a session never
--     carries both contexts.
--   * The diocesan branch (SEPARATE permissive policies, so the canonical tenant_isolation policy
--     never changes) on the HR tables that a delegation reaches:
--       hr_categories      SELECT          delegated categories of actively linked parishes
--       hr_tickets         SELECT, UPDATE  tickets in delegated categories
--       hr_ticket_messages SELECT, INSERT  of such tickets
--       hr_approvals       SELECT, INSERT  of such tickets
--       absences           SELECT          of actively linked parishes (read-only)
--     CONFIDENTIAL categories and tickets are excluded outright (SDD §25.4/§25.7: the organization's
--     confidential handler path stays closed until its own application policy and read reasons exist).
--     staff_profiles and leave_entitlements get no diocesan branch (nothing in the portal needs them).
--   * org_links / org_delegations (tenant tables, the parish side keeps tenant_isolation): a
--     SELECT-only policy that shows a diocesan session its OWN ACTIVE link rows, which is what the
--     HR policies above join on. A revoked link disappears from the very next statement.
--   * access_log: an INSERT-only policy that lets a diocesan session write the entry of its own
--     read/action into the PARISH's log (actor organization in `detail.orgId`), only for an actively
--     linked parish and only for HR tickets; the session cannot read the log.
CREATE OR REPLACE FUNCTION app.current_org_id() RETURNS uuid
  LANGUAGE plpgsql STABLE PARALLEL SAFE SET search_path = ''
  AS $$
DECLARE
  org text := nullif(pg_catalog.current_setting('app.org_id', true), '');
BEGIN
  IF org IS NOT NULL THEN
    -- raises when a tenant (setting or token claim) is declared as well (SDD §25.7)
    PERFORM app.current_tenant_id();
  END IF;
  RETURN org::uuid;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.current_org_id() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_org_id() TO churchy_app;
--> statement-breakpoint
ALTER TABLE "hr_anonymous_codes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "hr_anonymous_codes" TO churchy_app;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "hr_anonymous_codes" AS PERMISSIVE FOR ALL TO churchy_app
  USING (tenant_id = (SELECT app.current_tenant_id()))
  WITH CHECK (tenant_id = (SELECT app.current_tenant_id()));
--> statement-breakpoint
CREATE POLICY "org_active_links" ON "org_links" AS PERMISSIVE FOR SELECT TO churchy_app
  USING (org_id = (SELECT app.current_org_id()) AND status = 'active');
--> statement-breakpoint
CREATE POLICY "org_active_delegations" ON "org_delegations" AS PERMISSIVE FOR SELECT TO churchy_app
  USING (
    org_id = (SELECT app.current_org_id())
    AND EXISTS (
      SELECT 1 FROM org_links l
      WHERE l.org_id = org_delegations.org_id AND l.tenant_id = org_delegations.tenant_id
        AND l.status = 'active'
    )
  );
--> statement-breakpoint
CREATE POLICY "org_delegated" ON "hr_categories" AS PERMISSIVE FOR SELECT TO churchy_app
  USING (
    NOT confidential
    AND EXISTS (
      SELECT 1 FROM org_delegations d
      WHERE d.org_id = (SELECT app.current_org_id()) AND d.tenant_id = hr_categories.tenant_id
        AND (d.hr_category_key = '*' OR d.hr_category_key = hr_categories.key)
    )
  );
--> statement-breakpoint
CREATE POLICY "org_delegated_read" ON "hr_tickets" AS PERMISSIVE FOR SELECT TO churchy_app
  USING (
    NOT confidential
    AND EXISTS (
      SELECT 1 FROM org_delegations d
      WHERE d.org_id = (SELECT app.current_org_id()) AND d.tenant_id = hr_tickets.tenant_id
        AND (d.hr_category_key = '*' OR d.hr_category_key = hr_tickets.category_key)
    )
  );
--> statement-breakpoint
CREATE POLICY "org_delegated_update" ON "hr_tickets" AS PERMISSIVE FOR UPDATE TO churchy_app
  USING (
    NOT confidential
    AND EXISTS (
      SELECT 1 FROM org_delegations d
      WHERE d.org_id = (SELECT app.current_org_id()) AND d.tenant_id = hr_tickets.tenant_id
        AND (d.hr_category_key = '*' OR d.hr_category_key = hr_tickets.category_key)
    )
  )
  WITH CHECK (
    NOT confidential
    AND EXISTS (
      SELECT 1 FROM org_delegations d
      WHERE d.org_id = (SELECT app.current_org_id()) AND d.tenant_id = hr_tickets.tenant_id
        AND (d.hr_category_key = '*' OR d.hr_category_key = hr_tickets.category_key)
    )
  );
--> statement-breakpoint
-- Messages and approvals follow their ticket: the sub-select is itself subject to the ticket policies.
CREATE POLICY "org_delegated_read" ON "hr_ticket_messages" AS PERMISSIVE FOR SELECT TO churchy_app
  USING (
    EXISTS (
      SELECT 1 FROM hr_tickets t
      WHERE t.tenant_id = hr_ticket_messages.tenant_id AND t.id = hr_ticket_messages.ticket_id
    )
  );
--> statement-breakpoint
CREATE POLICY "org_delegated_insert" ON "hr_ticket_messages" AS PERMISSIVE FOR INSERT TO churchy_app
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM hr_tickets t
      WHERE t.tenant_id = hr_ticket_messages.tenant_id AND t.id = hr_ticket_messages.ticket_id
    )
  );
--> statement-breakpoint
CREATE POLICY "org_delegated_read" ON "hr_approvals" AS PERMISSIVE FOR SELECT TO churchy_app
  USING (
    EXISTS (
      SELECT 1 FROM hr_tickets t
      WHERE t.tenant_id = hr_approvals.tenant_id AND t.id = hr_approvals.ticket_id
    )
  );
--> statement-breakpoint
CREATE POLICY "org_delegated_insert" ON "hr_approvals" AS PERMISSIVE FOR INSERT TO churchy_app
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM hr_tickets t
      WHERE t.tenant_id = hr_approvals.tenant_id AND t.id = hr_approvals.ticket_id
    )
  );
--> statement-breakpoint
CREATE POLICY "org_linked_read" ON "absences" AS PERMISSIVE FOR SELECT TO churchy_app
  USING (
    EXISTS (
      SELECT 1 FROM org_links l
      WHERE l.org_id = (SELECT app.current_org_id()) AND l.tenant_id = absences.tenant_id
        AND l.status = 'active'
    )
  );
--> statement-breakpoint
CREATE POLICY "org_hr_audit" ON "access_log" AS PERMISSIVE FOR INSERT TO churchy_app
  WITH CHECK (
    entity = 'hr_ticket'
    AND detail ->> 'orgId' = ((SELECT app.current_org_id())::text)
    AND EXISTS (
      SELECT 1 FROM org_links l
      WHERE l.org_id = (SELECT app.current_org_id()) AND l.tenant_id = access_log.tenant_id
        AND l.status = 'active'
    )
  );
--> statement-breakpoint
-- The platform-maintained working-day calendar (L-12, public holidays and swapped working days; no
-- personal data) is read by the `absences` repository through the platform role, like plans.
GRANT SELECT ON TABLE "workday_calendar" TO churchy_platform;
--> statement-breakpoint
CREATE POLICY "platform_read" ON "workday_calendar" AS PERMISSIVE FOR SELECT TO churchy_platform
  USING (true);
