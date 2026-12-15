# Real sign-in (Supabase Auth) and platform operators

Security-review label applies (auth, session, MFA). Implements SDD §10 and §13 for deployments
without demo mode (`DEMO_MODE=0`).

## Environment variables (app host)

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL. With the next one it switches `/belepes` from "unavailable" to real sign-in. |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable (anon) key; the app never uses the secret key for sign-in. |
| `SUPABASE_SECRET_KEY` | Secret (admin) key, server only, Sensitive in Vercel, never in demo (the demo start-up check refuses it). Lets *Beállítások > Felhasználók* invite an e-mail address that has no account yet (Supabase Auth admin, `server/user-provisioner.ts`). Without it such an invitation fails; people who already have an account can still be added. |
| `DATABASE_URL_PLATFORM` | Platform-role connection: operator and membership lookups (0032). Without it nobody gets an actor. |
| `APP_ENV` | `staging`, `uat` or `production`: session cookies get `Secure`. |
| `APP_URL` (optional) | App origin for the magic link callback (`https://app.example`). Default: the request host. |

## Supabase project settings

- Auth, URL configuration: add `<app origin>/belepes/megerosites` to the redirect allow-list.
- Disable "Allow new users to sign up" (accounts come from invitations only; the app also sends
  magic links with `shouldCreateUser: false`).
- Enable MFA (TOTP) in Auth settings.
- Email template *Invite user*: Hungarian, informal, and its button links to `{{ .RedirectTo }}` (the app's `/belepes`), not `{{ .ConfirmationURL }}`: the app signs people in with a magic link there, and an admin invite link carries no one-time code for `/belepes/megerosites`. The invited person enters their address on `/belepes` and signs in.
- Email template for the magic link: link to `{{ .ConfirmationURL }}`.

## Creating the first platform operator

1. Invite the person in the Supabase dashboard (Auth, Users, Invite). Migration 0032's trigger on
   `auth.users` creates their `profiles` row.
2. As the migration role: `insert into platform_operators (user_id) values ('<auth user id>');`
3. They sign in at `/belepes`, are sent to `/belepes/ketlepcsos` to enrol TOTP (QR code), and then
   land on `/platform/egyhazak`.

Church members: owners and admins invite them in Munkatér (*Beállítások > Felhasználók > Új*), which
creates the account through Supabase Auth and adds the membership (needs `SUPABASE_SECRET_KEY`).

## Behaviour

- Session cookies (`sb-*-auth-token`) are httpOnly, host-only, `SameSite=Lax`; the proxy renews
  them. Public church hosts never set or receive them.
- TOTP is mandatory for platform operators, church owners/admins, leaders and the HR roles: until
  the session is `aal2` the person is an anonymous visitor to every page and action.

## Provisioning a real church on the Munkatér-only plan

For a church that keeps its own website and uses only Munkatér (plan `munkater`, SDD §19.1), e.g.
Golgota Budapest. Prerequisites: migrations applied, `db seed-plans` run, the owner invited in
Supabase Auth (Auth, Users, Invite). Run with the schema-owner `DATABASE_URL` and `APP_ENV` set to
`staging` or `production` (the command refuses `local`/`ci`/`demo`); it is one transaction.

```bash
APP_ENV=production DATABASE_URL=<owner url> pnpm --filter @churchy/db db provision-church \
  --slug golgota --name "Golgota Budapest" --denomination ev \
  --owner-email <invited address> --owner-name "<Családnév Keresztnév>" \
  --external-site https://golgotabudapest.hu --dry-run
```

Drop `--dry-run` to commit. It creates the church (`munkater`, tier `s50` unless `--ws-tier`), the
owner's membership (`owner`, workspace role `leader`), their `people` row and an `audit_log` entry;
it fails without writing when the slug or the owner is unknown. The church is then reachable at
`<slug>.churchy.hu/munkater` (the owner signs in with a magic link and TOTP); its public hosts
redirect to `--external-site`. Later plan and module changes: platform console, *Egyházak*.
Verify the denomination preset with the owner (`ev` is a placeholder for the right one).
