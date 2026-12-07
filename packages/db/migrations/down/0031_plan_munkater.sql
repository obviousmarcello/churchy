-- Down of 0031_plan_munkater: PostgreSQL cannot remove an enum value, so the value stays (unused).
-- Churches on the plan go back to the free plan and the plan row is removed.
UPDATE "tenants" SET "plan_key" = 'ingyenes' WHERE "plan_key" = 'munkater';
--> statement-breakpoint
DELETE FROM "subscriptions" WHERE "plan_key" = 'munkater';
--> statement-breakpoint
DELETE FROM "plans" WHERE "key" = 'munkater';
