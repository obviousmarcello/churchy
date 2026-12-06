# Redesign every page: plan

Status: ready-for-human

How we redesign all ~142 routes of `apps/web`, the email templates and the church themes. The tools are Impeccable (the `impeccable` skill) and the design-for-ai doctrine (`obviousmarcello/design-for-ai`, `references/`). The decisions below come from a 2026-12-01 interview with the product owner. Product truth stays in `PRODUCT.md` and `docs/01-PRD.md`; this file only decides how things look and how they are structured.

## 1. Decisions

| Topic                  | Decision                                                                                                                                                                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scope                  | Both layers: Churchy's product (landing, login, app, diocese, platform, onboarding, emails) **and** the church public-site themes.                                                                                                                                  |
| Visual world (product) | **The category standard, played straight**, at the finish of the peers below. No ironic twist, no smuggled quirks. A seeded direction roll (degraded: no catalog challengers) offered a print-shop world and a church letterboard world. The owner chose the canon. |
| Craft bar / peers      | App: Linear, Things, Notion. Builder and landing: Squarespace, Framer. Church-specific: Planning Center. Reference-grade copy and demos: Stripe, Vercel.                                                                                                            |
| Keep from today        | **Nothing.** The cream ground, Cormorant Garamond, burgundy, robot illustration, rounded hero bands and pill chips are evidence of what to avoid.                                                                                                                   |
| Admin + Munkatér       | **One signed-in app, one shell.** Website editing becomes one section beside calendar, booking, music, HR. Navigation is filtered by `can()`.                                                                                                                       |
| Workspace identity     | A Churchy app **tinted by the church**: the church's name, logo and one accent identify whose workspace it is. The church's public theme is never worn inside the app.                                                                                              |
| Structure              | In scope: IA, navigation, page merges and splits, section order. Every PRD requirement and route purpose survives, and changed URLs keep redirects.                                                                                                                 |
| Light / dark           | Designed for four scenes: a phone in daylight, a dim church or stage, an office PC, and following the system's dark mode everywhere.                                                                                                                                |
| Anti-goals             | Generic SaaS; church kitsch; old-fashioned. "Trendy/cold" was _not_ ruled out, but older users still need warmth and legibility.                                                                                                                                    |
| Religious symbols      | **Per denomination preset.** None in Churchy's chrome. A preset decides what its theme may use; the Reformed preset stays aniconic.                                                                                                                                 |
| Church themes          | **Two to start**, each a **distinct structure**. Each gets **its own direction round** when we reach it. Typography-led: complete with zero photos. **Generous** customization, with contrast always enforced.                                                      |
| Fonts                  | Free licences, self-hosted, latin-ext only (ő, ű).                                                                                                                                                                                                                  |
| Order                  | **Landing first.** It sets the product world, which then flows into the app, the portals and the themes.                                                                                                                                                            |

### Conflicts with the docs (to resolve in the PR that starts the work)

1. **PRD FR-104** requires at least 3 themes; the owner chose **2 to start**. _Decided 2026-12-04:_ **2 at launch, a 3rd after GA**; the PRD change is proposed with Phase 6.
2. **SDD theme table (§5.4)** names Klasszikus / Letisztult / Közösségi with Cormorant, Inter and Nunito. Both themes are replaced, so the SDD table is rewritten after each theme's direction round.
3. **SDD/CLAUDE.md route model** treats `/admin` and `/munkater` as separate areas. The merged shell changes navigation; URLs may stay (see §4.1), but the docs must describe one app.
4. **design-for-ai vs. canon on type.** design-for-ai fails Inter, Roboto, Open Sans and Arial as primary fonts. Impeccable's operate mode allows workhorse sans faces in product UI. We satisfy both: a workhorse sans that is **not** on either list (see §3.2).
5. **SDD §25.7 (diocese context terms)** says the diocese renders with the neutral preset. Phase 5 uses the organization's own denomination preset (falling back to neutral), so a Catholic diocese says _plébánia_, not _gyülekezet_. The SDD needs that line updated.

## 2. What is wrong today (evidence, 2026-12-01 captures)

Captures were taken in demo mode at 1440 px and 390 px: landing, login, three church homes, schedule, admin (dashboard, schedule, announcements, appearance), Munkatér (Ma, calendar, liturgy, booking) and diocese (overview, requests).

- **One look everywhere, and it is a known AI cluster.** Landing, app and default church theme all use a cream ground, the Cormorant Garamond display serif and a burgundy accent. design-for-ai's `ai-tells.md` lists this as the "Cream+serif+terracotta cluster", and Impeccable's calibration lists it first.
- **Cards as the universal container**: dashboard, Munkatér _Ma_, liturgy list, feature grid, examples, FAQ. Same radius, same padding, same soft shadow.
- **The icon-tile + heading + text card grid** appears on the landing features and the examples.
- **Big-number metric tiles** on the diocese overview ("hero-metric template").
- **Decorative ornament in the hero bands**: an arch pattern (Catholic theme) and concentric rings (Baptist theme). They are a picture of a website, not a working part.
- **Pill everything**: buttons, filters, badges and quick actions all use the same pill shape, so actions and labels are indistinguishable.
- **Defects**
  - On the Reformed and Baptist sites, the church name wraps and collides with the nav (1440 px).
  - Munkatér renders inside the church's public header (Miserend, Hirdetések… sit next to the app nav).
  - The admin "Gyors feladatok" (quick tasks) look like disabled tabs.
  - The diocese dashboard shows the formal _Ön_ ("Az Ön hatóköre"), which conflicts with the tegező decision.
- **The robot illustration** on the landing page carries no product truth beyond "robots", and the owner did not keep it.

## 3. The product world: the category standard, done properly

What "canon at full fidelity" means here. Phase 1 makes it concrete as tokens; the documenter then writes `DESIGN.md` from the built result.

### 3.1 Principles

- **Familiar on purpose.** Patterns a category-fluent user trusts at once: top bar plus side nav, tables, forms, tabs, command palette, breadcrumbs. Distinction lives in precision, never in strangeness.
- **The product proves itself.** The landing shows the real thing working. Use the live import of a pasted URL, real screens of the app (demo data, labelled as fictitious) and a real church site rendered in each theme. No illustrations standing in for the product, and no claims.
- **Restrained colour.** Tinted neutrals plus **one** accent, chosen in Phase 1. The accent marks primary actions, current selection and focus only. Semantic colours cover success, warning, danger and info. No burgundy, no purple/indigo (`#6366F1`, `#8B5CF6`, `#A855F7`), no cyan-on-dark, no gradients.
- **Light and dark as equals.** The palette is built in OKLCH with paired light and dark values from day one, and follows `prefers-color-scheme`. A separate **stage** scheme (dim, low blue, large type) covers projection, sheet music, rehearsal and the mixer.
- **Hierarchy from space and weight, not boxes.** Group with whitespace and hairlines; use a container only when the content is a real object, such as a request, a booking, a song or an event. Never nest cards.
- **Motion conveys state only.** 150–250 ms, ease-out, honours `prefers-reduced-motion`. The current `Stagger`/`Reveal` entrance animations go away everywhere.

### 3.2 Typography

- **One workhorse sans** carries UI, headings and data. It has tabular numerals for schedules and times and a 1.2 type ratio in the app (Impeccable operate rules). The landing may use a larger, fluid display scale.
- **Hard limits**
  - Free and self-hosted, with latin-ext (verify ő and ű at all weights).
  - At most two font files on public pages.
  - Not Inter, Roboto, Open Sans or Arial (design-for-ai must-pass).
  - Not on Impeccable's overused list (DM Sans, Plus Jakarta Sans, Instrument Sans, IBM Plex, Space Grotesk, Outfit, Syne…).
- **Phase 1 test shortlist** (test, don't assume; pick by rendering real Hungarian schedules and forms at 16–17 px on a low-end Android):
  - _Atkinson Hyperlegible Next_: built for low-vision readers, which fits the 55+ audience.
  - _Figtree_.
  - _Hanken Grotesk_.
  - _Geist_: Vercel peer; check that its latin-ext and its tone aren't too cold.
- **No display serif in the product.** Church themes choose their own type in their direction rounds.

### 3.3 Components (`packages/ui`, `packages/themes` admin scope)

Every interactive component needs all its states: default, hover, focus-visible, active, disabled, loading, error, success, plus empty and skeleton for data. Specific changes:

- **Button**: rectangular with a small radius, never pill-shaped. Variants: primary, secondary, ghost, danger. Icon placement and sizes are consistent.
- **Badge/status**: small, low-chroma, readable without colour (icon or text). Pills are reserved for filters only.
- **Card**: demoted. It stays for real objects only. A footer slot pins actions to the bottom, which also fixes the landing's uneven _Megnyitás_ links.
- **Table**: the default for lists in the app, with tabular numerals, sticky header, row actions, a mobile collapse into labelled rows, and skeleton loading.
- **Page header**: title, one-line context, primary action on the right, breadcrumbs above. No icon-above-heading.
- **Nav**
  - Sidebar with sections, collapsible, filtered by `can()`, plus a bottom tab bar on phones for the 4–5 most used destinations.
  - A church switcher for multi-church users and the platform operator, and an org switcher in the diocese portal.
- **Command palette (⌘K)**: jump to any page and create an event, news, announcement or request.
- **Forms**: labels above, help below, errors inline with recovery text, optimistic saves with undo where safe.
- **Browser surfaces themed**: selection colour, focus ring, scrollbar in the app, caret, underline offset.

### 3.4 Copy

Plain tegező Hungarian everywhere (finishes the tone pass inside every surface we touch).

- **No marketing buzzwords**: no "seamless", "powerful", "all-in-one".
- **No aphoristic contrast lines** ("Nem csak X. Y."), no em-dash runs, and no "01/02/03" section numbers unless they're real steps.
- **Controls name their action.** Errors name the problem and the fix.
- All strings stay in `messages/hu.json`; terminology still comes through `t.term()`.

## 4. Structure changes

### 4.1 One app shell (merges `/admin` and `/munkater`)

**Proposed navigation** (each item filtered by `can()` and entitlements; group labels are product terms, final wording comes in Phase 2):

| Group                | Items (today's routes)                                                                                                                                                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ma**               | Ma (`/munkater`) is the home for everyone. It merges today's admin dashboard warnings and quick tasks (`/admin`) with _my_ assignments, today's agenda and approvals waiting on me.                                                                                   |
| **Naptár**           | Naptár, Események, Események csoportok, Esemény-hirdetések (`/munkater/naptar`, `/munkater/esemenyek/*`)                                                                                                                                                              |
| **Foglalás**         | Új foglalás, Enyéim, Jóváhagyás, Termek (`/munkater/foglalas/*`, `/munkater/termek/*`)                                                                                                                                                                                |
| **Liturgia és zene** | Liturgia, Sablonok, Énektár (+ jogok, jogi javaslatok, PDF, kép), Kotta, Próba, Vetítés, Vetítési témák, Keverőpult, Bibliafordítások (`/munkater/liturgia/*`, `/enektar/*`, `/kotta`, `/proba`, `/vetites/*`, `/vetitesi-temak`, `/keverpult`, `/biblia-forditasok`) |
| **Emberek**          | Névjegyzék, Csapatok, Képzések (`/munkater/nevjegyzek/*`, `/csapatok/*`, `/kepzesek/*`)                                                                                                                                                                               |
| **HR**               | Kérelmeim / HR, Távollét, Helyettesítés (`/munkater/hr/*`, `/tavollet/*`)                                                                                                                                                                                             |
| **Weboldal**         | Hirdetések, Hírek, Események (public), Oldalak, Miserend (+ kivételek), Helyszínek, Munkatársaink, Kérések (+ űrlapok), Megjelenés (+ menü, lábléc, nyitóoldal, kifejezések), Modulok (`/admin/*` content + appearance)                                               |
| **Beállítások**      | Felhasználók, Csomag, Számlázás, Domain, Egyházmegye kapcsolat, Indítás (onboarding checklist), Értesítések (`/admin/felhasznalok/*`, `/csomag`, `/szamlazas/*`, `/domain`, `/egyhazmegye`, `/inditas`, `/munkater/ertesitesek`)                                      |

**URLs.** Phase 2 keeps every existing URL and changes only the shell, so policies, e2e specs and links keep working. Decided and done 2026-12-06: `/admin/*` moved under `/munkater` (`/munkater/weboldal/*`, `/munkater/beallitasok/*`), old URLs redirect (308); route map in SDD §11.1.

**Duplicate "Események".** Today both `/admin/esemenyek` (public events) and `/munkater/esemenyek` (internal) exist. Phase 3 decides whether they become one event model with a visibility switch (needs a data-model check against the SDD) or stay separate with clear names.

### 4.2 Other shells

- **Diocese portal (`/egyhazmegye`)**: the same app system and components, with an org context instead of a church tint. It has its own short nav: Áttekintés, Kérelmek, Távollét, Jelentések, Plébániák, Sablonok, Munkatársak.
- **Platform console (`/platform/*`)**: the same app system, operator context.
- **Stage surfaces** (`/vetites` controller, `/vetites/kepernyo`, `/vetites/overlay`, `/kotta` and the other sheet-music views) use the **stage** scheme, full-bleed with no shell. They're built for distance reading, gloves-off touch targets and offline use.
  - _Decided in Phase 4 (2026-12-04):_ `/proba` (building the rehearsal setlist), `/vetitesi-temak` (projection theme editor) and `/keverpult` (mixer connection setup) are **preparation** pages done at a desk, so they stay in the app shell and follow the app scheme. Their live parts hand off to stage surfaces: the rehearsal opens the projection controller, and the live mixer controls sit in that controller.
- **Dev tools (`/fejlesztes/*`)** use the app system with a visible "fejlesztői" marker, at lower priority.

### 4.3 Public church sites

- **Two themes, each a different structure** (decided per round, e.g. a schedule-led one vs. a news- and community-led one).
- **Shared fixed points across both themes**
  - The next service is answerable in one screen within 10 seconds (G2).
  - The schedule, announcements, contact and _Impresszum_ are always one tap away.
  - No cookies, and pages read without JavaScript.
- **Typography-led**: each theme looks finished with zero photos. Photos enhance, never fill a hole.
- **Generous customization**, all within the theme's rules:
  - colours: base, accent, surface pairing;
  - curated font pairings;
  - density;
  - per-section style variants and logo handling.
  - The contrast validator (FR-103) blocks anything below AA.
- **Symbols per preset.** The Reformed preset is aniconic, and the others may use forms their preset allows. Churchy's chrome never adds symbols.
- **Fix in passing**: header name wrapping. Long church names need a deliberate two-line lockup and must never overlap the nav.

## 5. Phases (landing first)

Every phase runs the same loop:

1. **Brief**: Impeccable `shape` for the surface, which writes the surface brief and direction contract under `.impeccable/surfaces/`.
2. **Build**: Impeccable new-work in the established world, code-led (no image generation here).
3. **Look**: `impeccable shot` at 1440 / 768 / 390, light and dark.
4. **Check**
   - Impeccable `detect`;
   - design-for-ai `scripts/detect.mjs` plus `references/visual/checklists.md` and the `ai-tells.md` "Must Pass" list;
   - `/impeccable audit`: axe 0 serious/critical, keyboard, 200 % zoom, reduced motion.
5. **Review**: the impeccable-finish-reviewer, a fresh agent, with fixes per its verdict.
6. **Document**: the impeccable-documenter updates `DESIGN.md` + `.impeccable/design.json`.
7. **Ship**: PR per surface group, keeping the repo's DoD. Strings go in `hu.json`, the three demo churches still work, contract and e2e tests stay green, and visual goldens (`e2e/__screenshots__`) are updated deliberately in the same PR.

| Phase                                 | Surfaces                                                                                                                                                                                                             | Why here                                                                                                                     | Output                                                                                                                               |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **1. World + landing**                | `/` landing, `/belepes`, `/site-builder-info`, `/piszkozat/[token]` (draft preview chrome), `/uj-egyhaz` (setup wizard), platform header/footer                                                                      | The owner's order: the landing defines the world. Draft preview and wizard are the landing's direct continuation.            | Tokens (colour light/dark, type, space, radius, elevation, motion), the font decision, a first `DESIGN.md`, restyled base components |
| **2. App shell + daily screens**      | Merged shell, _Ma_, Naptár (month/week/day/agenda), Foglalás (új, enyéim, jóváhagyás), HR új/lista/részlet, Értesítések, ⌘K                                                                                          | Daily use, and the biggest structural change. Proves the system on dense, stateful screens.                                  | Shell, nav model, table/form/empty/skeleton patterns                                                                                 |
| **3. Website editing (former admin)** | All 51 `/admin/*` routes: content CRUD + previews, Miserend + kivételek, Helyszínek, Munkatársaink, Kérések + űrlapok, Megjelenés (all tabs), Modulok, Felhasználók, Csomag, Számlázás, Domain, Egyházmegye, Indítás | Same shell. FR-301/NFR-10: an editor aged 55+ does the weekly announcement in ≤ 3 min.                                       | Editor, preview and settings patterns                                                                                                |
| **4. Music & stage**                  | Liturgia (+ sablonok), Énektár (all), Kotta, Próba, Vetítés (+ képernyő, overlay), Vetítési témák, Keverőpult, Bibliafordítások, Csapatok, Névjegyzék, Képzések                                                      | Specialist surfaces; the stage scheme is new. Music has its own data layer (ADR-20) but uses the same UI system.             | Stage scheme, offline states, H/B notation display                                                                                   |
| **5. Diocese, platform, dev tools**   | 8 `/egyhazmegye/*`, `/platform/webhely-epito/*`, 4 `/fejlesztes/*`                                                                                                                                                   | Smaller audiences on the same system. Replace the metric-tile overview with a worklist-first overview.                       | Org context, operator context                                                                                                        |
| **6. Church theme A**                 | All 19 public routes in theme A, plus theme preview in Megjelenés                                                                                                                                                    | Its own direction round (`concept-seed --scope direction`, mode by page; run with network so the catalog deals challengers). | Theme A structure, customization schema, preset symbol rules                                                                         |
| **7. Church theme B**                 | All 19 public routes in theme B                                                                                                                                                                                      | Its own round; must differ structurally from A.                                                                              | Theme B                                                                                                                              |
| **8. Emails & print**                 | `packages/email` templates (account, assignment, booking, contact, hr, music, plan, request), print styles (announcements, schedule, request PDF)                                                                    | Small but visible everywhere; reference-number-only rules stay.                                                              | Email + print styles from the system                                                                                                 |

Phases 2–5 and 8 inherit the Phase 1 world, so no new direction rounds are needed. Themes 6 and 7 are the only new worlds.

## 6. Page inventory (every route)

Mode: **P** persuade, **O** operate, **R** read, **S** stage. Notes give the page-specific redesign intent beyond "apply the system".

### Platform and onboarding (Phase 1)

| Route                | Mode | Intent                                                                                                                                                                                                                                                                                                                      |
| -------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/` landing          | P    | URL field first, as now. Replace the robot illustration with the **real import running**: stages stream into a live preview of the drafted site. Below: real app screens per area (demo data, labelled); the two themes on the same church; data/GDPR answers; examples. No icon-card grid; features are shown, not listed. |
| `/belepes`           | O    | Single focused form. Magic link first, then password, then TOTP. The demo accounts panel is clearly demo-only.                                                                                                                                                                                                              |
| `/site-builder-info` | R    | Plain-language bot info page; documentation styling.                                                                                                                                                                                                                                                                        |
| `/piszkozat/[token]` | O    | The draft as the hero, wrapped in a thin Churchy review bar: what was imported, what to check, expiry countdown, "claim this site".                                                                                                                                                                                         |
| `/uj-egyhaz`         | O    | Wizard with visible steps, saved progress and a live preview pane on desktop.                                                                                                                                                                                                                                               |

### Merged app (Phases 2–4; today `/munkater/*` 53 routes, `/admin/*` 51 routes)

| Area                    | Routes                                                                                                                                                 | Mode | Intent                                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ma                      | `/munkater` (+ `/admin` dashboard merged)                                                                                                              | O    | Personal agenda and pending actions first (accept/decline in one tap, approvals). Website warnings appear for editors only. No card stack: a sectioned list. |
| Naptár                  | `/naptar`, `/naptar/[id]`, `/naptar/uj`                                                                                                                | O    | Real calendar views with readable event chips, a filter drawer, an agenda view on phones, and a 500-entry month that stays fast (NFR-13).                    |
| Események               | `/esemenyek` (+ `[id]`, `szerkesztes`, `uj`, `uj/sorozat`, `csoportok`, `hirdetesek`, `naptar`)                                                        | O    | Table plus detail. The recurrence editor shows Hungarian rule text live (`packages/events`).                                                                 |
| Foglalás                | `/foglalas` (+ `[id]`, `enyim`, `jovahagyas`, `termek`, `uj`), `/termek/foglalasok/[id]`                                                               | O    | Time grid per room, conflicts impossible and explained inline, ≤ 1 min to book (G8).                                                                         |
| HR                      | `/hr`, `/hr/[id]`, `/hr/uj`, `/hr/uj/[categoryId]`, `/tavollet`, `/tavollet/helyettes/[id]`                                                            | O    | Ticket list with status/SLA, a confidential marker, an approval chain. No personal data in previews.                                                         |
| Emberek                 | `/nevjegyzek` (+ `[id]`), `/csapatok` (+ `[id]`), `/kepzesek` (+ `[id]`, lessons, edit)                                                                | O/R  | Directory table with Hungarian collation. Team rota grid. Course lessons get reading layout.                                                                 |
| Liturgia                | `/liturgia` (+ `[id]`, `sablonok`)                                                                                                                     | O    | Service list as a table with plan status; the plan editor is an ordered run sheet with songs, keys, people and files.                                        |
| Énektár                 | `/enektar` (+ `[id]`, `szerkesztes`, `uj`, `jogok`, `jogi-javaslatok`, `kep/[id]`, `pdf/[id]`)                                                         | O    | Song library table, song detail with chords in H/B notation, rights panel.                                                                                   |
| Stage                   | `/kotta`, `/vetites`, `/vetites/kepernyo`, `/vetites/overlay` (preparation: `/proba`, `/vetitesi-temak`, `/keverpult` stay in the app shell, see §4.2) | S    | Stage scheme, full-bleed, offline, huge targets. Projection themes are content, not chrome.                                                                  |
| Bibliafordítások        | `/biblia-forditasok`                                                                                                                                   | O    | Settings-style list.                                                                                                                                         |
| Értesítések             | `/ertesitesek`                                                                                                                                         | O    | Inbox list, read/unread, links to the source.                                                                                                                |
| Weboldal: content       | `/admin/hirdetesek`, `/hirek`, `/esemenyek`, `/oldalak` (each with `[id]`, `uj`, `[id]/elonezet`)                                                      | O    | Table, editor, preview. One editor layout with the preview _exactly_ as visitors see it (FR-304). Weekly announcement in ≤ 3 min (NFR-10).                   |
| Weboldal: schedule      | `/admin/rend`, `/admin/rend/kivetel`                                                                                                                   | O    | Rules editor beside an 8-week calendar preview (FR-311); exceptions with holiday presets.                                                                    |
| Weboldal: places/people | `/admin/helyszinek` (+ `[id]`, `uj`), `/admin/munkatarsak` (+ `[id]`, `uj`), `/admin/termek` (+ `[id]`, `uj`, `blokkok/*`)                             | O    | Table plus form, with consistent create/edit flows.                                                                                                          |
| Weboldal: requests      | `/admin/kerelmek` (+ `[id]`, `urlapok`, `urlapok/[key]`, `urlapok/uj`)                                                                                 | O    | Inbox with status, assignee and notes; form builder. Sensitive by default.                                                                                   |
| Weboldal: appearance    | `/admin/megjelenes` (+ `kifejezesek`, `lablec`, `menu`, `nyitooldal`), `/admin/modulok`                                                                | O    | Live theme preview at real size. Theme choice shows _structure_, not swatches. Generous controls with contrast guards.                                       |
| Beállítások             | `/admin/felhasznalok` (+ `[id]`, `uj`), `/csomag`, `/szamlazas` (+ `fizetes/[id]`, `visszaigazolas`), `/domain`, `/egyhazmegye`, `/inditas`            | O    | Settings layout. Plan comparison honest, with no dark patterns (design-for-ai `deceptive-patterns`). Onboarding checklist with progress.                     |

### Diocese portal (Phase 5, 8 routes)

| Route                                                                 | Intent                                                                                                                 |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `/egyhazmegye`                                                        | Worklist first: overdue, awaiting approval, new. Replace the big-number tiles with a compact status line. Tegező copy. |
| `/kerelmek`, `/kerelmek/[id]`                                         | Cross-parish ticket table and detail with an audit-visible access note.                                                |
| `/tavollet`, `/jelentesek`, `/plebaniak`, `/sablonok`, `/munkatarsak` | Tables, reports with exports, linked parishes with onboarding status only.                                             |

### Platform console and dev tools (Phase 5)

`/platform/webhely-epito`, `/platform/webhely-epito/[draftId]`, `/fejlesztes/kimeno-levelek`, `/komponensek`, `/media`, `/szerkeszto`. These use the app system. `/fejlesztes/komponensek` becomes the **living component gallery** every later phase checks against.

### Church public sites (Phases 6–7, 19 routes × 2 themes)

| Route                                                             | Intent                                                                                                             |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `site-home`                                                       | Next service in the first screen per location. Then announcements, news and events per the home composer (FR-107). |
| `term/service-schedule`                                           | Week view with date jump. Exceptions stand out without colour alone. Printable.                                    |
| `term/announcements`                                              | Latest in one click; archive by Sunday; printable; PDF attachment.                                                 |
| `esemenyek`, `esemenyek/naptar`, `esemenyek/[eventSlug]`          | List and month views, .ics, per-event page.                                                                        |
| `hirek`, `hirek/[postSlug]`                                       | Reading layout (R mode): measure, rhythm, cover image optional.                                                    |
| `templomaink`, `templomaink/[slug]`                               | Locations with address, map behind click-to-load, opening hours, accessibility.                                    |
| `term/rites`, `term/rites/[rite]`, `term/rites/[rite]/bejelentes` | Rite info as steps and documents; request form with consent; calm, private tone.                                   |
| `term/staff`                                                      | People grouped (clergy, staff, council), family name first.                                                        |
| `term/giving`                                                     | Bank account 8-8-8, _közlemény_, 1 % info, QR.                                                                     |
| `kapcsolat`                                                       | Office hours with exceptions, contact form.                                                                        |
| `[pageSlug]`                                                      | Block-editor pages (R mode).                                                                                       |
| `impresszum`, `adatkezeles`                                       | Legal reading layout.                                                                                              |

## 7. Anti-slop guardrails (both toolkits, enforced every phase)

Fail the phase if any of these ship without a written, owner-approved reason:

1. **Fonts**: Inter, Roboto, Open Sans or Arial as primary; any face on Impeccable's overused list; a display font in UI labels or data.
2. **Colour**: cream+serif+terracotta; cyan or acid-green on dark; the purple/indigo/violet triplet; gradients on text or buttons; grey text on coloured grounds; pure `#000`/`#fff` everywhere; identical 0.1-alpha shadows on 3+ elements.
3. **Layout**: same-size icon+heading+text card grids; cards nested in cards; big-number metric hero; everything centred; uniform spacing with no grouping; a one-sided coloured bar on rounded boxes.
4. **Details**: decorative glass/blur; glows; sparklines as decoration; emoji or Unicode as icons (one icon library, one stroke); eyebrow/kicker labels above section headings; 01/02/03 section numbers as decoration.
5. **Motion**: bounce/elastic easing; the same fade-up on every section; scroll-triggered reveals on product pages.
6. **Copy**: buzzwords, aphoristic contrast lines, em-dash runs, "___ theater", and a headline + subhead + CTA + logo-strip template where every line could belong to another product.
7. **Church kitsch** (owner anti-goal): stained-glass gradients, parchment, doves, gold flourishes, and any symbol not allowed by the theme's preset.
8. **Old-fashioned** (owner anti-goal): bevels, centred body text, tiny type, cramped tables.
9. **Generic SaaS** (owner anti-goal): unmodified shadcn/Tailwind default radius, spacing and shadows. Our tokens must differ deliberately.

## 8. Open decisions (owner)

1. Final **typeface** (from the §3.2 shortlist after rendering tests) and the **accent colour**. Both are decided in Phase 1 with screenshots, not in the abstract.
2. ~~**Name of the merged app**~~: decided 2026-12-06, **Munkatér** for everything.
3. ~~**URL consolidation**~~: decided 2026-12-06, everything moves under **`/munkater`**; old `/admin/*` URLs redirect permanently.
4. ~~**Public vs. internal events**~~: decided 2026-12-06, **one**. The data model is already one (`events` with `visibility`, SDD ADR-9/ADR-16, one `repos.events`), so this is a UI merge: one Események section with a visibility switch.
5. ~~**PRD FR-104**~~: decided 2026-12-04, 2 at launch, a 3rd after GA.
6. ~~**Roll service access**~~: `impeccable.style` allowed in the environment on 2026-12-04.
7. **Theme structures** (decided 2026-12-04): theme A is **schedule-led** (the week's services and this Sunday's announcements are the front page), theme B is **community-led** (events, groups and people first, the schedule as a strong strip).

## Comments

- 2026-12-06: Owner decided the app name (Munkatér), URLs (all under `/munkater`, `/admin` redirects) and one events section. Phases 3–8 shipped to dev/uat/prod at `c71ebb7`.

- 2026-12-04: Phases 3–5 and 8 built and in review. Owner decided the theme structures (A schedule-led, B community-led), FR-104 (2 at launch, 3rd after GA) and allowed the catalog host.
- 2026-12-01: Interview complete; product world = category standard (owner's choice over the rolled print-shop world and the letterboard world). Plan written; no code changed.
