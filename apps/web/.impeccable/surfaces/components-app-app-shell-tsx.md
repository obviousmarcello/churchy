---
version: 1
slug: "components-app-app-shell-tsx"
primary_target: "components/app/app-shell.tsx"
related_targets: ["components/app/app-frame.tsx","components/app/command-palette.tsx","app/munkater/page.tsx","app/munkater/layout.tsx","app/admin/layout.tsx","components/app/org-frame.tsx","components/app/operator-frame.tsx"]
---

# Munkatér app shell (`/munkater/*`, `/admin/*`)

Mode: Operate. Phase 2 of `.scratch/redesign/spec.md`: one signed-in app (owner decision: named *Munkatér*; website editing is its *Weboldal* section). Light only until Phases 3–4 verify every page in dark (owner decision 2026-12-01).

- **Audience:** staff at the office PC, volunteers (14–80) on phones a few times a month, editors aged 55+.
- **Task:** reach today's work and any permitted section in one or two moves; answer assignments in one tap.
- **Constraints:** sections come only from `filterNav()`/`can()` and module switches; URLs unchanged (`/admin/*`, `/munkater/*`); every control ≥ 44 px; strings in `messages/hu.json`; test hooks `data-section`, `data-nav-item`, `area-sections` kept.
- **Also covered (Phase 5):** the diocese portal (`components/app/org-frame.tsx`) and the operator frame for the platform console and dev tools (`components/app/operator-frame.tsx`) run on this shell unchanged; see `app-egyhazmegye-page-tsx.md` and `components-app-operator-frame-tsx.md`. The shell only gained an optional `showSignOut` for contexts with no signed-in actor.
- **Untouched:** page content beyond the daily screens (Phases 3–4), the church public sites.

## Direction contract

THESIS: The category standard for a working app: a fixed left sidebar with the church and every permitted place in a few named groups, a jump-to search (⌘K), content on a near-white field. It refuses a second header bar on desktop, pill tabs, shadowed card stacks and entrance motion.

OWN-WORLD: DESIGN.md product world (Figtree, one green #005f3f, green-tinted neutrals, 6/8 px radii, hairlines over boxes). The church shows only as its own name, monogram and its own primary colour in a 32 px tile (6 px radius).

STORY: A volunteer opens the app on a phone, sees *Ma* with what needs their answer, taps Elfogadom, and reaches Naptár or Liturgia from the bottom bar; an office manager on a PC moves between booking, HR and website editing from one sidebar or ⌘K.

FIRST VIEWPORT: Desktop: 264 px sidebar on #f5f8f6 (church tile + name + "Munkatér", the "Ugrás… ⌘K" field, unheaded block Ma/Naptár/Foglalás/Értesítések, then headed groups Liturgia és zene, Emberek, Ügyintézés, Weboldal, Beállítások, with "Weboldal megtekintése" and Kilépés at the foot); content column up to 72rem with a 32 px bold title, muted date or lead, page actions right-aligned. Phone: 56 px top bar (church tile and name, search, menu) and a bottom bar with up to four places.

FORM: canon (standing exit, product world inherited from Phase 1); seed:a013851ea0ae76fc.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
