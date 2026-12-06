# UI patterns: permissions and messages

Moved from `CLAUDE.md` (2026-12-06) so every agent session doesn't load them. Read this before touching UI visibility, server actions, navigation or user-visible strings.

## Permissions in UI (pattern)

Visibility is always decided by `can()` from `@churchy/policy`; the UI never inspects roles.

- **Who is acting:** `getActor()` from `apps/web/server/session.ts` (anonymous in Phase A). It is the only file allowed to read role lists; the demo role switcher plugs in there (`setActorResolver()` / replacing `defaultResolver`).
- **Server components:** `canServer(action, resource)` or `can(await getActor(), …)` from `apps/web/lib/permissions/server.ts`.
- **Client components:** wrap the tree in `<PermissionsProvider actor={await getActor()}>`, then use `useCan(action, resource)` or `<Can action resource fallback>` from `apps/web/lib/permissions/client.tsx`. Resource types come from `ResourceByAction`; without a provider everything is denied.
- **Navigation:** declare `requires: { action }` (plus optional `module` / `entitlement`, stubbed until D-25 / D-87) on each `PermissionNavItem` and filter with `filterNav(items, actor, ctx)`. See `apps/web/lib/app-nav.ts`.
- **Hiding is not enforcing:** server mutations still go through the policy wrapper in `apps/web/server/policy.ts`:
  - server actions: `export const save = withPolicy(action, (scope, ...args) => resource | null, (scope, ...args) => …)` returns `{ ok: true, value } | { ok: false, status: 403 | 404 }`; route handlers (`POST`/`PUT`/`PATCH`/`DELETE`): `withPolicyRoute(…)` returns an empty 403/404.
  - It resolves `getActor()` + `getRequestContext()`, hands the handler a repository `ctx`, and calls the same `can()`. Deny by default; 404 when the resolver returns `null`, the resource or actor belongs to another tenant/org, or `{ conceal: true }`; 403 otherwise. Denials are reported to the audit sink (`setPolicyAuditSink()`) without personal data.
  - Exemptions: `publicAction()` (anonymous public-site submissions, only under `app/(public)/`) and `demoAction()` (demo switcher/dev tools, only `server/demo-actions.ts` and `app/fejlesztes/`).
  - `eslint.policy.mjs` (`policy/require-policy-wrapper`) fails on any unwrapped server action, inline `"use server"` function or mutating route handler.
- **Lint:** `eslint.permissions.mjs` forbids role-string comparisons/`includes`/`switch` and `.websiteRoles` / `.workspaceRoles` / `.orgRoles` access in `apps/web` and `packages/ui` (except `server/session.ts`). If you need a new check, add a policy action, not a role test.

## Messages & terminology in UI (pattern)

- **Strings:** `messages/hu.json`, namespaces `common`, `public`, `admin`, `munkater`, `music` (merged Music Sheet DB), `portal`, `platform` (platform console, e.g. `platform.siteBuilder`), `dev`, `email` (notification templates, `packages/email`). Keys are typed (`apps/web/global.d.ts`), so a wrong key fails `pnpm typecheck`.
- **Server components:** `const t = await getT("public.home")` from `apps/web/i18n/server.ts`. **Client components:** `useT("…")` from `apps/web/i18n/client.tsx`. Both are next-intl translators plus `t.term(key)`.
- **Terminology:** write `{service.plural}`, `{serviceSchedule.nom}`, `{community.article}` … (forms `nom`, `lower`, `slug`, `plural`, `article`) in a message; they are resolved from the tenant's `TermForms` before ICU formatting (`apps/web/i18n/request.ts`). Use `t.term("serviceSchedule").slug` in code. Term data comes through `TermSource` (`apps/web/i18n/terms.ts`, built on `effectiveConfig()` from `@churchy/presets`).
- **Dates, times, names, addresses, phones, bank accounts:** `<FormattedDate>`, `<FormattedTime>`, `<PersonName>`, `<Address>`, `<Phone>`, `<BankAccount>` from `@churchy/ui` (props only, built on `@churchy/hu`).
- **Validation messages:** pass `huZodErrorMap` from `@churchy/i18n` (`schema.safeParse(x, { error: huZodErrorMap })`) or call `configureZodHungarian()` once.
- **Lint:** `i18n/no-hardcoded-text` fails on JSX text and on string literals in user-facing props (`title`, `aria-label`, `alt`, `placeholder`, `label`, `*Label`, `*Title`, …) in `apps/web` and `packages/ui` (tests and e2e exempt). Punctuation/digits, CSS variables, URLs, kebab-case ids and `<code>`/`<kbd>` text are allowed; anything else needs a message, or `// eslint-disable-next-line i18n/no-hardcoded-text -- reason`.
