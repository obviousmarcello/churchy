# Runbook: real sign-in with Supabase Auth (D-04)

Real sign-in is **off** until a deployment opts in. Without it, a non-demo deployment shows the
"not available here" notice on `/belepes`, and demo deployments use the role switcher (D-92).
Demo mode refuses to start when `AUTH_PROVIDER` is set (`apps/web/lib/demo/safety.ts`).

Code: `apps/web/server/auth/` (rules, adapters, cookies), `apps/web/server/auth-actions.ts`
(actions), `apps/web/server/session.ts` (`actorFromSession`), `apps/web/proxy.ts` (token refresh),
screens under `apps/web/app/(platform)/belepes/`, migration `packages/db/migrations/0030_auth.sql`.

## 1. Database

Apply migration `0030_auth` (sign-in tables, `auth_rate_limit_take()`, the platform role's
user-scoped reads of `memberships` and update of `profiles`):

```bash
DATABASE_URL=… pnpm --filter @churchy/db db up
```

## 2. Supabase project settings (dashboard)

| Where | Setting |
| --- | --- |
| Authentication → Sign In / Providers → Email | Email provider on; **"Allow new users to sign up" off** (accounts come from invitations); confirm email on. |
| Authentication → Sign In / Providers → Email | **Email OTP expiration: 900 seconds** (15 minutes; magic links and reset links). |
| Authentication → Multi-Factor | **TOTP enabled** (enroll + verify). Phone MFA off. |
| Authentication → URL Configuration | Site URL: the app domain. **Redirect URLs**: `https://*.churchy.hu/belepes/link` plus each staging host in `AUTH_ALLOWED_HOSTS`, e.g. `https://churchy-web-git-uat-obviousmarcello.vercel.app/belepes/link`. |
| Authentication → Email Templates | Paste the templates from `supabase/templates/` (subjects are in each file's header comment): Magic Link, Reset Password, and under Security notifications *Password changed* and *MFA factor enrolled* (turn those two notifications on). |
| Authentication → Sessions | Optional: inactivity timeout 30 days (the app's cookie is 30 days sliding anyway). |
| Project Settings → Authentication → SMTP | Built-in mailer for staging (rate-limited by Supabase). Production needs a custom **EU** SMTP provider (open decision, D-04 dependency). |

Supabase hashes passwords with bcrypt; the app adds the password rules and the offline breached
list before any password is set (`server/auth/passwords.ts`).

## 3. Environment variables (Vercel)

| Variable | Value | Needed for |
| --- | --- | --- |
| `AUTH_PROVIDER` | `supabase` | Turns real sign-in on (explicit opt-in). |
| `SUPABASE_URL` | project URL | Supabase Auth calls. |
| `SUPABASE_PUBLISHABLE_KEY` | publishable key | Supabase Auth calls (server-side only). |
| `SUPABASE_SECRET_KEY` | secret key | Only the lost-authenticator flow (removing TOTP factors after a recovery code). Without it that flow reports a failure. |
| `DATABASE_URL_PLATFORM` | `churchy_platform` connection | Memberships, rate limits, recovery codes. |
| `AUTH_ALLOWED_HOSTS` | comma-separated host names | Staging hosts without an app domain, e.g. the `uat` Vercel host. Production uses `*.APP_BASE_DOMAIN`. |
| `APP_BASE_DOMAIN` | `churchy.hu` (default) | Which hosts carry sessions. |
| `PUBLIC_BASE_DOMAIN` | the neutral public domain | Never carries a session. |
| `AUTH_HASH_SECRET` | random, ≥ 32 characters | Keys the HMACs in rate-limit keys (falls back to `REQUEST_HASH_SALT`). |
| `AUTH_2FA_REQUIRED_ROLES` | e.g. `owner,admin` | Per-role 2FA enforcement; empty = off. Switched on by D-48 / D-78 / D-85. |
| `DEMO_MODE` | `0` | Must be off. |

## 4. Rollout order

1. `uat` first: apply the migration, set the variables on the `uat` branch scope, configure
   Supabase, redeploy, sign in with a test account (fictitious data only).
2. Check: magic link (opens, works once, expired after 15 min), password sign-in, 6th wrong
   attempt refused, *Kijelentkezés minden eszközről* signs out a second browser on its next
   request, 2FA enrolment + prompt + recovery code, no `churchy_session` cookie on public hosts.
3. `prod` only after the S1 security gate (CLAUDE.md "Security before real data").

## Troubleshooting

- **Link says "Ez a link már nem érvényes" immediately:** the template still uses
  `{{ .ConfirmationURL }}` (Supabase redeems the token on the GET) or the redirect URL is not
  allow-listed. Use the templates from `supabase/templates/`.
- **`/belepes` says sign-in is not available:** `AUTH_PROVIDER`, the Supabase variables or
  `DATABASE_URL_PLATFORM` are missing, or `DEMO_MODE=1`.
- **Signed in but every page is anonymous:** the host is not an app host — add it to
  `AUTH_ALLOWED_HOSTS` (staging) or use `<slug>.churchy.hu`.
