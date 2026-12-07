# Real sign-in (Supabase Auth) and platform operators

Security-review label applies (auth, session, MFA). Implements SDD §10 and §13 for deployments
without demo mode (`DEMO_MODE=0`).

## Environment variables (app host)

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL. With the next one it switches `/belepes` from "unavailable" to real sign-in. |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable (anon) key; the app never uses the secret key for sign-in. |
| `DATABASE_URL_PLATFORM` | Platform-role connection: operator and membership lookups (0032). Without it nobody gets an actor. |
| `APP_ENV` | `staging`, `uat` or `production`: session cookies get `Secure`. |
| `APP_URL` (optional) | App origin for the magic link callback (`https://app.example`). Default: the request host. |

## Supabase project settings

- Auth, URL configuration: add `<app origin>/belepes/megerosites` to the redirect allow-list.
- Disable "Allow new users to sign up" (accounts come from invitations only; the app also sends
  magic links with `shouldCreateUser: false`).
- Enable MFA (TOTP) in Auth settings.
- Email template for the magic link: link to `{{ .ConfirmationURL }}`.

## Creating the first platform operator

1. Invite the person in the Supabase dashboard (Auth, Users, Invite). Migration 0032's trigger on
   `auth.users` creates their `profiles` row.
2. As the migration role: `insert into platform_operators (user_id) values ('<auth user id>');`
3. They sign in at `/belepes`, are sent to `/belepes/ketlepcsos` to enrol TOTP (QR code), and then
   land on `/platform/egyhazak`.

Church members: invite them, then add a `memberships` row for their church (the invitation flow
of D-xx does this once it runs against the DB).

## Behaviour

- Session cookies (`sb-*-auth-token`) are httpOnly, host-only, `SameSite=Lax`; the proxy renews
  them. Public church hosts never set or receive them.
- TOTP is mandatory for platform operators, church owners/admins, leaders and the HR roles: until
  the session is `aal2` the person is an anonymous visitor to every page and action.
