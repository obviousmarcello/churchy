# Site builder: URL -> draft church site (D-34, SDD ADR-21)

Platform operators paste the address of a church's existing public website and get a **draft site** in Churchy's own
content model (pages, news, announcements, locations, service schedule, images). Nothing is published; the church
reviews and publishes. Two entry points: the operator console, and (owner decision, reverses the earlier operators-only
rule) **the landing page's paste-URL box for anyone**, strictly rate-limited and cookie-free: see
[Public flow](#public-flow-landing-page).

## Pipeline

```
crawl (SSRF-safe fetcher, robots.txt)  ->  extract (parse5, JSON-LD, meta, patterns)  ->  scrub personal data
   ->  plan (Claude, strict tool use, Zod)  ->  verify every claim against the crawl  ->  draft (site_drafts)
   ->  operator review (switch items off)  ->  apply
```

Code: `apps/web/server/site-builder/` (pure logic, no secrets), `server/site-builder-*.ts` (wiring, actions, platform
database), `app/platform/webhely-epito/` (operator UI and the streaming route), `server/jobs/site-builder-purge.ts`.

### Guardrails (each is a unit test)

- **Fetcher** (`fetcher.ts`, `ssrf.ts`): http(s) only, ports 80/443, no credentials in URLs, no single-label or `.local/.internal`
  hosts, no private/loopback/link-local/metadata/multicast/reserved addresses (IPv4, IPv6, IPv4-mapped, NAT64, 6to4,
  Teredo). **Every hop** (first request and each of at most 5 redirects) is re-checked. The address check runs inside the
  connection's own DNS `lookup`, so the socket connects only to an address the guard validated (no DNS-rebinding window); a
  mixed answer (public + private) is refused. Timeouts, a byte cap on the *decompressed* body (zip bombs), content-type
  allow-lists, no cookies, no auth headers, user agent `ChurchySiteBuilder/1.0`.
- **Scope** (`site-fetcher.ts`, `domain.ts`): one registrable domain per run (hand-maintained second-level and shared-hosting
  suffix lists, so two churches on `*.blogspot.com` are different sites), at most 30 pages, 60 images, 64 MiB; images
  from other domains are listed but never downloaded.
- **robots.txt** (`robots.ts`, RFC 9309): the `ChurchySiteBuilder` group wins over `*`, longest match wins, `Crawl-delay`
  honoured (capped at 5 s, 0.5 s minimum between requests per origin). 404 = no rules, 401/403/5xx/unreachable = do not
  crawl. `noindex`/`noai` pages are skipped. Redirects are checked against robots again.
- **Personal data** (`personal-data.ts`): only institutional contact data stays (generic mailboxes such as `iroda@`, JSON-LD
  organisation contacts, phones on office-labelled lines). All other e-mails and phones, health and bereavement
  paragraphs, and name lists (members, baptisms, name days) are removed **before** anything goes to the model or the
  draft. Names of clergy in their institutional role are kept as text (decision of the owner); their personal contacts
  are not. Rite information (funerals, confession times) is kept. No personal data in logs: the route logs nothing, the
  audit entry has ids, counts and the host only.
- **Model** (`llm.ts`, `plan-schema.ts`, `prompt.ts`): `claude-sonnet-5-5`, effort `medium`, cached system prompt,
  strict `submit_plan` tool (forced tool choice is not supported on this model), server-side fallback beta; output
  validated with Zod. The model only decides and condenses (roles of pages, facts, short Churchy-written copy in neutral
  informal Hungarian); the church's own page texts are carried over by the extractor, never re-emitted. Crawled text is data
  inside `<crawl>` tags; the only output channel is the schema, URLs outside the crawl are dropped, service times need the
  same weekday and time on their source page, addresses must appear in the crawl.
- **Cost cap**: the prompt is shrunk in steps until its estimated cost fits; if it cannot, the run fails before any call.
  `SITE_BUILDER_MAX_COST_USD` (default 1) and `SITE_BUILDER_MAX_INPUT_TOKENS` (default 120000).
- **Drafts** expire after `SITE_BUILDER_DRAFT_TTL_HOURS` (default 24, 1-168) and the hourly worker job `site-builder-purge`
  deletes the expired, not applied ones.
- **Consent**: the operator confirms "the church asked us to prepare its site from this address". The build refuses without
  it; the draft metadata records the statement and time, the audit log entry `site_builder.build` the fact (not the note).

## Access

`platform.siteBuilder.use` (`packages/policy`): granted to `PlatformActor` only; denied to tenant, organization,
anonymous and impersonating support actors. UI (`can()` hides the page: 404), the route (`withPolicyRoute`) and the actions
(`withPolicy`) use it. **Real operators** need Phase B auth to resolve a `PlatformActor` in `server/session.ts` (today only the
demo persona *Üzemeltető* does); until then the console is reachable in demo mode only.

## Apply

- **New church** (operator): `createTenant` with `allowReserved` and the drafted `site_config`, and a `seed` hook that
  runs the content INSERTs, marks the draft applied and writes the `site_builder.apply` audit entry (with the source URL of
  every page and post) **in the same transaction**. Everything lands unpublished. Needs the owner's `auth.users` id.
  Migration 0027 admits those INSERTs for a tenant created in the last ten minutes only.
- **Existing church** (owner): the operator creates the draft with a target church; the owner applies it in *Beállítás*
  (`/munkater/beallitasok/inditas`) under their own context through the repositories (`applyDraftWithRepositories`): additive only (slugs
  get a suffix, an existing announcement week is skipped, the schedule is only filled when empty, identity and theme stay),
  unpublished. The draft is read through the platform role filtered by `target_tenant_id` (no tenant-role grant on drafts).
  No impersonation anywhere.
- **Images** are carried over only when the draft is applied, and only the ones the operator kept (images from other
  domains are never downloaded; photos flagged *may show people* travel only if the operator left them on, and
  arrive with `people_consent = false`). Flow (`media-carry.ts`, `media-sink.ts`): download through the SSRF-safe
  `SiteFetcher` (robots, scope, budgets, jpeg/png/webp/gif/avif <= 8 MiB, no SVG) -> sharp re-encode to webp (EXIF/ICC
  stripped, longest side <= 2400 px, decoder pixel cap, content sniffed so a lying content type fails) -> upload to the
  private Storage bucket `site-media` as `t/<tenant_id>/media/<uuid>.webp` -> `media` row (alt from the draft, else
  marked decorative) -> image blocks point at the new media ids; blocks of failed images are dropped.
  - New church: download and encode run before the platform transaction; the upload and the `media` INSERTs run inside the
    seed of the same transaction. Storage is not transactional, so if the transaction rolls back the uploaded objects are
    removed again (best effort).
  - Existing church: through `repos.media.create`; if the apply fails afterwards the objects and rows are removed again.
  - A failing image (fetch, decode, size, upload) is only counted (`summary.mediaFailed`); the apply goes on. The
    result shows *N kép* and how many images did not make it. Not logged: bytes, URLs of images, upstream error bodies.
  - Without Supabase env the sink is absent and images stay listed candidates (the apply reports the count). Demo mode
    uses the fixture site and an in-memory sink (no network). The church logo: new church: the tenant id is chosen
    before `createTenant`, the logo is uploaded first and its media id is written into the drafted `site_config.identity.logoMediaId`
    at the tenant INSERT (the platform role stays INSERT-only on `tenants`), the media row with that id is inserted in the seed; if the logo
    fails, `logoMediaId` stays unset and the result says so (`logoMissing`). Existing church: `identity.logoMediaId` is set through the
    tenant repository only when the church has no logo yet.
  - **Who writes to Storage:** a server-minted, 60-second tenant JWT (`mintTenantToken`, role claim `churchy_site_media`,
    `tenant_id` of the church) through the Storage REST API (supabase-js). No service-role key. Migration
    `0028_site_media` creates the NOLOGIN role (no table grants; granted to `authenticator`) and, where the `storage`
    schema exists, the bucket (private, 10 MB, `image/webp`) and policies on `storage.objects` (SELECT, INSERT, DELETE; no
    UPDATE, so no overwrite) limited to bucket `site-media` and `t/<claim tenant>/media/<uuid>.webp`. The platform apply
    uses the same token for the freshly created tenant; the policy cannot additionally require "fresh tenant" (the role
    has no read access to `tenants`, and a SECURITY DEFINER helper was judged more surface than value): the token is only
    minted by these two server paths. Serving the media publicly is a later media route (not part of this).

## Why a route handler, not a pg-boss job

A run is short (<= 30 pages, one model call), the operator waits and watches the stages (NDJSON stream), the result is a
draft that expires anyway, and a job would need its own status table. The route allows 300 s (`maxDuration`) and two builds at
a time per server. If runs ever get longer or run unattended, move `buildDraft` into a `site-builder` pg-boss queue; the
pipeline has no request dependencies (progress callback and abort signal only).

## Configuration

| Variable | Needed for |
| --- | --- |
| `DATABASE_URL_PLATFORM` | drafts, church creation (live mode) |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWT_SECRET` | image carry-over to Storage (same variables as the music module) |
| `ANTHROPIC_API_KEY` | the plan call (the platform key, like the music research) |
| `SITE_BUILDER_MAX_COST_USD`, `SITE_BUILDER_MAX_INPUT_TOKENS`, `SITE_BUILDER_DRAFT_TTL_HOURS` | optional limits |

Modes (`server/site-builder-mode.ts`): **demo** (`DEMO_MODE`): the fictitious fixture church (`site-builder/fixtures.ts`) from memory
and a fake model, a notice says so, no network/key/DB. **live**: platform DB and key present. **off**: the page says what is
missing. Tests and e2e use the in-memory transport and the fake planner; loopback fixtures exist only as a code-level option of
`fetchPublic` that throws in production and is not reachable from env or config (tested).

## Dependency

`parse5` (apps/web, exact pin): a spec-compliant HTML5 parser with no dependencies and no DOM or scripting; imported only in
`site-builder/html.ts`. Needed because the stack has no HTML parser and regex extraction of real-world pages is unsafe.

## Deploying migration 0027

Forward migration, applied to the dev/staging project `churchy` through the Supabase MCP (verbatim SQL minus comments); the platform
login role needs no change (`churchy_platform` gains the grants). Verify: `site_drafts` RLS enabled and forced, no grant to `anon`,
`authenticated`, `churchy_app`, `churchy_music`; `churchy_platform` has INSERT only on the seven content tables.

## Deploying migration 0028 (site media)

Applied to the dev/staging project `churchy` with `apply_migration` (`0028_site_media`, verbatim SQL minus comments). It creates the
role `churchy_site_media`, the bucket `site-media` and the four storage policies (`site_media_select/insert/delete`,
`site_media_buckets_read`). Verified live (a DO block that ends in a deliberate exception, so nothing persists): own-tenant
insert allowed; another tenant's prefix, another bucket, a non-uuid/`.png` name and `public.media` denied. Down:
`migrations/down/0028_site_media.sql` (the bucket and its objects are kept). A real upload needs the server env above.

## Public flow (landing page)

Owner decision: the landing box starts the REAL crawl/collect/draft process for anonymous visitors. The visitor cannot apply
the draft (no sign-up yet); they get a read-only preview and a call to action.

```
landing box: URL + attestation + honeypot + proof-of-work
  -> GET  /webhely-keszito/kihivas   signed PoW challenge (no cookie)
  -> POST /webhely-keszito/epit      NDJSON stream: stage events ... then {type:"draft", token} | {type:"failed", code}
  -> /piszkozat/<token>              read-only preview (noindex, no-store, no-referrer), expires after SITE_BUILDER_DRAFT_TTL_HOURS
  -> button "Weboldal megtekintese" -> /piszkozat/<token>/weboldal/...   the generated demo website (see below)
/site-builder-info                   the bot and how to block it
```

Code: `server/site-builder/public/` (pure: config, url, token, bot-check, quota, run, store, claim), `server/site-builder-public.ts`
(wiring, mode), `server/platform-db/quota.ts` + `DbPublicDraftStore`, `app/(platform)/webhely-keszito/`, `app/(platform)/piszkozat/[token]`,
`app/(platform)/site-builder-info`, `components/platform/public-builder/`, `lib/site-builder/pow.ts` (shared PoW).

**Stream, not polling.** A run is <= 180 s and the visitor watches it; a poll would need a status table and a second public endpoint.
The route allows 300 s (`maxDuration`) and 4 public builds at a time per server. If runs ever outlive a request, move to a job.

### Modes (`publicBuilderMode`)

- **demo** (`DEMO_MODE=1`): the fixture church, the fake planner, in-memory counters and drafts. No network, key or DB. The
  kill switch does not apply; the typed address is validated, then ignored.
- **live**: `SITE_BUILDER_PUBLIC_ENABLED=1` **and** `DATABASE_URL_PLATFORM`, `ANTHROPIC_API_KEY`, `SITE_BUILDER_PUBLIC_SECRET` (>= 32 chars)
  are set. Real fetcher, Anthropic planner, `site_drafts` / `site_build_quota`.
- **off** (default): no live box; the landing shows only the sign-in. The endpoints answer 503/404.

**Deployment fact:** demo mode refuses to start when `ANTHROPIC_API_KEY` or `DATABASE_URL_PLATFORM` are set (`lib/demo/safety.ts`), so the
live public crawl cannot run on the demo deployment. It needs a NON-demo deployment (`APP_ENV=staging`, `DEMO_MODE` unset/0).
The owner must set: `APP_ENV=staging`, `SUPABASE_URL` (+ `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWT_SECRET` only if images should
later be carried over), `DATABASE_URL_PLATFORM` (role `churchy_platform`), `ANTHROPIC_API_KEY`, `SITE_BUILDER_PUBLIC_SECRET`
(random, >= 32 chars; signs the PoW challenges and derives the daily IP salt), `SITE_BUILDER_PUBLIC_ENABLED=1`; migration 0029 applied.
Run the worker (`pnpm worker`) so `site-builder-purge` also clears the counters. Put the app behind a proxy that sets a trustworthy
`x-forwarded-for` (Vercel does): the per-IP limit keys on its first address.

### Limits (all env, safe defaults)

| Variable | Default | Meaning |
| --- | --- | --- |
| `SITE_BUILDER_PUBLIC_ENABLED` | off | kill switch, on only for exactly `1` |
| `SITE_BUILDER_PUBLIC_IP_DAILY_LIMIT` | 3 | builds per hashed IP and UTC day (1 running at a time) |
| `SITE_BUILDER_PUBLIC_DAILY_BUDGET_USD` | 20 | all visitors together per UTC day; each run reserves its cap up front |
| `SITE_BUILDER_PUBLIC_MAX_PAGES` / `_MAX_IMAGES` | 40 / 20 | pages crawled / images listed (never downloaded) |
| `SITE_BUILDER_PUBLIC_MAX_COST_USD` / `_MAX_INPUT_TOKENS` | 0.30 / 60000 | per run |
| `SITE_BUILDER_PUBLIC_MAX_SECONDS` | 180 | wall time per run (abort signal through crawl and model call) |
| `SITE_BUILDER_PUBLIC_POW_BITS` | 16 | proof-of-work difficulty (about 65k hashes, 1-3 s in a browser) |
| `SITE_BUILDER_DRAFT_TTL_HOURS` | 24 | draft lifetime |

Quota design: one platform table `site_build_quota (scope, day)` (migration 0029, platform role only): `global` = builds and USD spent,
`ip:<hash>` = builds and the running slot (`active_until`, which also frees itself after the wall time if a run crashes), `pow:<nonce>` =
a spent challenge. Every check is a guarded `INSERT ... ON CONFLICT DO UPDATE ... WHERE <cap>` and `reserve` runs the global and
the per-IP upsert in one transaction, so the caps hold across serverless instances (tested with 12 concurrent requests). A run reserves
`SITE_BUILDER_PUBLIC_MAX_COST_USD`, then `settle` replaces it by the real cost (0 when the site was unreachable or robots blocked it).

### Guardrails

- URL: http/https, public DNS name, no IP literal, port 80/443 only, no credentials, <= 300 chars; query string and fragment are dropped
  before anything is crawled, stored or logged. The SSRF-safe fetcher re-checks every hop and the robots.txt rules apply as for operators.
- **Attestation** ("this is my church's website / I am authorised to use its content") is required; the draft metadata keeps the statement,
  the time, the host and the hashed IP (`meta.public`), the audit entry `site_builder.public_build` the host, counts, the hashed IP (column
  `audit_log.ip_hash`) and no actor. No raw IP, URL or text is stored or logged anywhere; IPs are hashed with a salt that rotates every UTC day.
- **Bot check** behind the `BotCheck` interface (`public/bot-check.ts`): a signed, single-use, 5-minute proof-of-work plus a honeypot field.
  Open decision: Turnstile or hCaptcha would replace `PowBotCheck` (needs a third-party script and CSP/privacy review).
- **Cookie-free (C-04):** no endpoint of the flow sets a cookie (tested); the token lives in the URL; the preview is `noindex`,
  `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`; no `localStorage`. The demo proxy exempts these paths from its demo cookie.
- **No media:** images stay candidates, shown as a placeholder with a source link (no hotlinking, no storage). Drafts expire; the hourly purge deletes them.
- **Errors are generic codes** (`invalid_url`, `no_attestation`, `bot_check`, `rate_limited`, `busy`, `unavailable`, `robots_blocked`, `unreachable`, `error`).
- **Opt-out:** `/site-builder-info` describes the bot (`ChurchySiteBuilder/1.0`) and the `robots.txt` rule that blocks it.
- `publicRoute()` (`server/policy.ts`) is the lint exemption for these route handlers, allowed only under `app/(platform)/webhely-keszito/`.

### Claim after sign-up

`public/claim.ts`: `DraftClaimer` interface with a no-op implementation (`claimed:false, not_implemented`). Nothing links to it any more
(the preview used to carry the token to `/uj-egyhaz?piszkozat=<token>`, which was a 404 outside demo mode); the preview only says
that keeping and editing the site with an account is coming. TODO: implement the claim once sign-up exists.

## Generated demo website (`/piszkozat/<token>/weboldal`)

Owner decision: a visitor with a draft gets a **browsable demo website** built from it, with no sign-in and no database tenant ("it is
just a demo site"). It is rendered by the SAME public-site routes, components and themes as a real church site (home, service
schedule, announcements, news, static and rite pages, locations, contact, as far as the draft has them).

### How it is hosted (no duplicated pages)

Public church sites read through the repository interfaces (`getRequestRepositories()`, `getRequestContext()`, `getSiteConfig()`).
The demo churches are served at `/demo/<slug>` by the proxy (a simulated host resolution) and a base path that every internal link
goes through (`siteHref()`). The generated site reuses exactly that seam:

```
GET /piszkozat/<token>/weboldal/hirek
 -> proxy.ts   rate limit (120/min per hashed IP) -> loadDraftSite(token) (404 if none) -> headers (proxy only, client values dropped):
               x-churchy-site-base = /piszkozat/<token>/weboldal, x-churchy-site-draft = <token>
               -> the draft church's term routes (its denomination: /miserend or /istentiszteleti-rend) -> rewrite to /hirek | /site-home | /term/...
 -> normal public routes; the seam (server/draft-site.ts) sees the draft header:
      getRequestRepositories() -> mock repositories over a private in-memory store holding only this site (server/data-adapters.ts, draftSiteRepositories)
      getRequestContext()      -> the virtual church DRAFT_TENANT_ID ("draft-site")
      getSiteConfig()          -> its name, theme, terminology; getDemoState() -> null (no persona, no clock, no demo cookie); actor -> anonymous
```

Data flow: `PublicDraftStore.getByTokenHash(sha256(token))` (platform role `churchy_platform`, or the in-memory store in demo mode; no
new grant, no migration, no write) -> `draftToSiteContent()` (`server/site-builder/draft-site.ts`: pure, defensive) -> cached per token
hash in memory (`server/draft-site-load.ts`: 60 s, a miss 10 s, at most 200 sites, never beyond the draft's own `expiresAt`) -> a
`MockStore` built from it once per cached object (always the mock adapter, whatever `DATA_ADAPTER_<MODULE>` says). The token is never a
cache key, never logged.

What the converter produces (items switched off in the review are left out, like an apply): the tenant (`planKey teljes`, no database
row) with identity, denomination, theme primary colour and office contact; pages (rite pages only when the key is one of the
preset's rites; slugs that belong to a route of the site get a suffix); posts; announcements (one per week); locations (a place named
after the church when only service times exist); one schedule period with the service rules. Modules without content in the draft are
switched off (news, announcements, schedule, locations, rites); events, staff, groups, gallery, documents, giving, search and the
liturgical calendar are always off. Everything else comes from the denomination's preset.

### What it deliberately does not do

- **No tenant, no storage, no database writes.** Nothing is persisted; a restart or the TTL discards the converted site.
- **No forms.** The contact form is not rendered (a notice says so: *Ez egy bemutató weboldal: az űrlapok nem működnek.*); there is
  no sign-in link; the schedule's day picker is a GET form. The rite request pages find no form definition and show the office contact.
- **No images.** Third-party images are never loaded or hotlinked: image blocks render a neutral, theme-coloured block with the alt text
  (`placeholders` of `<PageBlocks>`; the media rows carry the storage key `draft/placeholder`, which no code can turn into a URL).
  Images inside rich text are dropped. Source hosts are shown as plain text only (banner), never as links to the third party.
- **No cookies** anywhere in the flow (C-04), in demo mode as well: the proxy sets none, `getDemoState()` is null.
- **No indexing / caching / Referer:** `next.config.ts` sends `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow,
  noarchive` and `Referrer-Policy: no-referrer` for everything under `/piszkozat/`, the pages also carry `<meta name="robots">` and
  `referrer`. `sitemap.xml` / `robots.txt` do not exist under the base path.
- **Expiry:** a token without a live draft (expired, deleted, malformed, builder off) is a 404, like the preview page.

### Security notes (third-party content on a public page)

- **Rich text** (Tiptap JSON of pages, posts, announcements) is re-sanitised in `sanitizeRichText()` BEFORE it reaches the allow-list
  renderer: only paragraph, h2-h4, lists, quote, hard break, rule, and bold / italic / link marks survive; images, embeds, unknown
  nodes and marks, attributes and raw HTML never do (text stays text, React escapes it); depth, node count and text length are capped.
- **Links** go through `safeExternalUrl()`: absolute `http(s)`, `mailto`, `tel` only; no relative paths (they would point into Churchy), no
  `javascript:` / `data:` / `vbscript:` / `file:`, no credentials, no whitespace or control characters, <= 2000 characters. A bad link keeps
  its text. The renderer then adds `rel="noopener noreferrer nofollow ugc"` to external links (shared `<RichTextContent>`).
- **Page blocks** the draft can contain are heading, text, quote and image only (no CTA, embed or file blocks), and the renderer drops
  unknown blocks again.
- **Cost / abuse:** reads only; 120 requests a minute per hashed address (429 + `Retry-After`), the converter never throws on odd input
  (invalid items are dropped by the entity schemas). No CSP exists in the app today; nothing in this flow needs a relaxation (no external
  script, style, image or frame).
- **Privacy:** no personal data in logs; the proxy and loader log nothing, the token is only hashed.

Tests: `server/site-builder/draft-site.test.ts` (converter, sanitisers, repositories), `server/draft-site-load.test.ts` (token, expiry,
TTL, bounded cache, limiter), `server/draft-site-seam.test.ts` (seam, no demo session), `server/draft-site-proxy.test.ts` (rewrite, no
cookie, forged headers, 404, 429), `lib/draft-site-headers.test.ts`, `lib/site-base.test.ts`, `e2e/draft-site.spec.ts` (browse, banner,
no cookie, noindex, links under the base path, axe on mobile and desktop).

### Deploying migration 0029

Forward migration applied to the dev/staging project `churchy` through the Supabase MCP (verbatim SQL minus comments). It makes
`site_drafts.created_by` nullable, adds `site_drafts.public_token_hash` (unique) with a check that a draft has an operator or a token hash,
and creates `site_build_quota` with forced RLS and platform-role grants only. Down: `migrations/down/0029_site_build_public.sql`
(deletes anonymous drafts and the counters).
