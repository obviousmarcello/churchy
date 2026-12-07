-- D-90 [BE] S4: the `members` repository. `listOwnMemberships` (the church switcher) reads the
-- signed-in person's ACTIVE memberships across churches, which only the platform role can do (it
-- already reads the columns that decide the actor, 0032). The contract's `Membership` also carries
-- `invited_at` and `created_at`, so those two timestamp columns join the grant. The policy is
-- unchanged (`platform_read`: active rows). Hand-written; down: migrations/down/0034_members_own_memberships.sql.
GRANT SELECT ("invited_at", "created_at") ON TABLE "memberships" TO churchy_platform;
