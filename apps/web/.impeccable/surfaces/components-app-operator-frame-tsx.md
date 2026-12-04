---
version: 1
slug: "components-app-operator-frame-tsx"
primary_target: "components/app/operator-frame.tsx"
related_targets: ["app/platform/layout.tsx","app/fejlesztes/layout.tsx","lib/operator-nav.ts","app/platform/webhely-epito/page.tsx","app/fejlesztes/komponensek/page.tsx","app/fejlesztes/kimeno-levelek/page.tsx"]
---

# Operator frame (`/platform/*`, `/fejlesztes/*`)

Mode: Operate. Phase 5 of `.scratch/redesign/spec.md` (§4.2 other shells): the platform console and the dev tools on the shared app shell, with Churchy itself as the context (`components/app/operator-frame.tsx` over `app-shell.tsx`).

- **Scope:** `/platform/webhely-epito` and `/platform/webhely-epito/[draftId]` (site builder), and `/fejlesztes/{kimeno-levelek,komponensek,media,szerkeszto}`. Routes and URLs are unchanged; the console moved out of the marketing route group into `app/platform/` with its own layout.
- **Audience:** Churchy operators and developers, on a PC, a few times a week. Never a church's own staff, never a visitor (the console is a 404 for anyone `can()` refuses; the dev tools are a 404 where `devRoutesHidden()`).
- **Job:** build and review a draft church site; read the demo outbox; check a component or the media library against the system. Move between these tools without going back to the landing page.
- **Constraints:** the site builder shows only for `can("platform.siteBuilder.use")` (`filterNav`, layout 404s otherwise), dev tools only where the environment serves them; the frame carries a Churchy monogram in Parish Green and no church tint; *Kilépés* only for a signed-in actor; strings in `messages/hu.json` (`platform.operator`), tegező; 32 px ink page title with the page's one action on the right (`AdminHeader`); the "fejlesztői oldal" notice is one quiet frame-level line (`data-testid="dev-marker"`), not an alert per page.
- **Chosen structure:** an unheaded group (*Weboldal-építő*) and a headed group (*Fejlesztői eszközök*, four tools); the first four items feed the phone bottom bar. The outbox's empty states are the sunken placeholder of the portal, *Kiürítés* is a quiet danger button, and the media upload uses a Hungarian-labelled button over a visually hidden native input. The component gallery is the product system by default (Figtree, Vestry White, Parish Green, hairline sections, an underline section nav, no ornaments). Church themes (Klasszikus, Letisztult, Közösségi, Tábla) live only in one scoped preview region that the theme playground drives.
- **Untouched:** the shell itself (sidebar, drawer, command palette), the marketing landing and sign-in layout, the church public sites, the content of the component demos below the chrome.
