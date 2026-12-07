-- Munkatér-only plan (owner decision 2026-12-06): a base plan without a public website. IF NOT EXISTS
-- keeps `up → down → up` working: PostgreSQL cannot drop an enum value, see the down file.
ALTER TYPE "public"."plan_key" ADD VALUE IF NOT EXISTS 'munkater' BEFORE 'ws_s50';
