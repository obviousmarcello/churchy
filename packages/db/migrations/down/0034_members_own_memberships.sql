-- Down of 0034_members_own_memberships.
REVOKE SELECT ("invited_at", "created_at") ON TABLE "memberships" FROM churchy_platform;
