---
version: 1
slug: "app-public-site-home-page-tsx"
primary_target: "app/(public)/site-home/page.tsx"
related_targets: ["components/site-header.tsx","components/home/next-services.tsx","app/(public)/term/service-schedule/page.tsx","app/(public)/term/announcements/page.tsx","components/public/site-footer.tsx"]
---

# Church theme A: Tábla (hymn board)

Scope: every public church-site route when the church's theme is `tabla` (Phase 6). Mode: Read, with the home and schedule as quick-answer pages. Visitor: a churchgoer or newcomer, often 55+, often on a phone, asking "when is the next service, where?" and "what was announced this Sunday?". Constraints: next service answerable in one screen within 10 s (G2); schedule, announcements, contact and Impresszum one tap away; no cookies; pages read without JavaScript; zero photos must still look finished; terminology from presets; Reformed preset aniconic, no symbols in any case in this theme's chrome.

## Direction contract

THESIS: Service times are set like the numbers on a church hymn board: large pale slot tiles on a flat painted board, read from across the room. It refuses the category's photo hero with a next-mass strip under it, and the cream-serif-gold parish look.

OWN-WORLD: Four colours only: the board (the church's primary, default deep green-black #1f2a26), the tile (near-white #f7f6f2), ink (#16181a) and one marker colour (the church's accent, default vermilion #c23b22). Flat paint, no texture, no shadows except the tile's inset slot edge. Barlow Semi Condensed for the board, tiles, headings and labels; Literata for reading text. Corners 2 px. Hairline rails divide board rows. State is a mark, not a hue: cancelled = struck tile, changed = notched tile, extra = tile with a plus rule; the regular time an exception replaces sits beside it, struck.

STORY: The visitor sees today's and tomorrow's services on the board without scrolling, with the next one ringed in the marker colour; unfolds the whole week in place; reads this Sunday's announcements in a calm column; finds earlier Sundays stacked behind it; reaches contact and Impresszum from the footer.

FIRST VIEWPORT: The board owns the top: the church name as a deliberate two-line uppercase lockup at left, navigation at right, then a page title and rails: Ma / Holnap / Változás, each a row of time tiles (52 px figures on desktop, 40 px on phones) with place and service type beside them; "Az egész hét" unfolds the week (a details/summary, works without JS). Below the board, on the near-white ground, the announcement sheet at a 62–68ch measure, with earlier Sundays in a narrow aside.

FORM: Énekszámtábla (hymn board), position 3 on the grounded list. seed:91889580352e9a2b. Raises: state is a mark (cutting bench); each exception shows the rule it changes (tensegrity); the week unfolds in place (Miura fold); four colours with total commitment (quarterly); one line per page marked as the one that matters (zine); chronology as depth for the announcement archive (sticker accretion).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Customization (generous, contrast enforced)
Board colour (primary), marker colour (accent), font pairing (tabla default; others as alternatives), density, logo in the masthead. The contrast validator checks tile ink on tile, board text on board and marker on both.

## Open
- Theme B (community-led) shipped in Phase 7; the old themes klasszikus/letisztult/kozossegi retired on 2026-12-04, with stored configs mapped on read (`migrateStoredTheme()`).
