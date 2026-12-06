---
name: Churchy (product world)
description: Churchy's own surfaces (platform pages, onboarding, later the signed-in app and portals), the category standard played straight.
colors:
  primary: "#005f3f"
  primary-contrast: "#ffffff"
  surface: "#fcfdfc"
  surface-raised: "#ffffff"
  surface-sunken: "#f0f3f1"
  surface-app: "#f5f8f6"
  ink: "#131a16"
  muted: "#414a45"
  border: "#dce1de"
  border-strong: "#7a837e"
  danger: "#8f1d1d"
  danger-soft: "#fcecea"
  success: "#1d5a2e"
  success-soft: "#e5f2e7"
  warning: "#6b4200"
  warning-soft: "#fcf0d2"
  info: "#164a7a"
  info-soft: "#e5edf7"
  inverse: "#0e1913"
  inverse-text: "#e7ede9"
  inverse-muted: "#abb4af"
  inverse-accent: "#86d9b0"
  dark-primary: "#6ccea1"
  dark-primary-contrast: "#07120d"
  dark-surface: "#101412"
  dark-surface-raised: "#161b18"
  dark-surface-sunken: "#0b0e0c"
  dark-surface-app: "#0d100e"
  dark-ink: "#e8ecea"
  dark-muted: "#afb6b2"
  dark-border: "#2a2f2d"
  dark-border-strong: "#707673"
  tabla-board: "#1f2a26"
  tabla-tile: "#f7f6f2"
  tabla-tile-raised: "#fbfbf9"
  tabla-tile-sunken: "#ecebe5"
  tabla-ink: "#16181a"
  tabla-muted: "#4a4f52"
  tabla-marker: "#e8502f"
  tabla-marker-text: "#ba4026"
  tabla-marker-on-board: "#eb6346"
  tabla-rail: "#d9d8d0"
  tabla-focus: "#1b4f9c"
  ujsag-paper: "#f3efe6"
  ujsag-paper-raised: "#f8f5ee"
  ujsag-paper-sunken: "#e9e4d8"
  ujsag-ink: "#1b2a6b"
  ujsag-muted: "#35427a"
  ujsag-spot: "#ee2a86"
  ujsag-spot-text: "#be226b"
  ujsag-spot-on-ink: "#f364a7"
  ujsag-spot-contrast: "#000000"
typography:
  display:
    fontFamily: "Figtree, Figtree Fallback, system-ui, sans-serif"
    fontSize: "clamp(2.375rem, 1.6rem + 3vw, 3.75rem)"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Figtree, Figtree Fallback, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  section:
    fontFamily: "Figtree, Figtree Fallback, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Figtree, Figtree Fallback, system-ui, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Figtree, Figtree Fallback, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
  caption:
    fontFamily: "Figtree, Figtree Fallback, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Figtree, Figtree Fallback, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.3
  small:
    fontFamily: "Figtree, Figtree Fallback, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.3
  tabla-heading:
    fontFamily: "Barlow Semi Condensed, Barlow Semi Condensed Fallback, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "0"
  tabla-tile-figure:
    fontFamily: "Barlow Semi Condensed, Barlow Semi Condensed Fallback, system-ui, sans-serif"
    fontSize: "3.25rem"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "tnum, lnum"
  tabla-reading:
    fontFamily: "Literata, Literata Fallback, Iowan Old Style, Palatino Linotype, Georgia, serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
  ujsag-display:
    fontFamily: "Bricolage Grotesque, Bricolage Grotesque Fallback, system-ui, sans-serif"
    fontSize: "clamp(2.75rem, 1.5rem + 5.4vw, 4.75rem)"
    fontWeight: 800
    lineHeight: 0.92
    letterSpacing: "-0.03em"
  ujsag-section:
    fontFamily: "Bricolage Grotesque, Bricolage Grotesque Fallback, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  ujsag-body:
    fontFamily: "Bricolage Grotesque, Bricolage Grotesque Fallback, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
  ujsag-fact:
    fontFamily: "Martian Mono, Martian Mono Fallback, ui-monospace, Menlo, Consolas, monospace"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.35
    letterSpacing: "0"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  tabla-tile: "2px"
  tabla-control: "3px"
  tabla-card: "4px"
  ujsag-control: "2px"
  ujsag-square: "0px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "7": "32px"
  "8": "40px"
  "9": "48px"
  "10": "64px"
  "11": "80px"
  "12": "96px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-contrast}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "44px"
    typography: "{typography.label}"
  button-secondary:
    backgroundColor: "#ebf2ef"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "44px"
  button-outline:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "44px"
  button-destructive:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface-raised}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "44px"
  input:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "44px"
  badge-status:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success}"
    rounded: "{rounded.sm}"
    padding: "2px 10px"
    typography: "{typography.caption}"
  card:
    backgroundColor: "{colors.surface-raised}"
    rounded: "{rounded.lg}"
    padding: "24px"
  disclosure-plain:
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "12px 16px"
    height: "44px"
  button-outline-sm:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
    typography: "{typography.caption}"
  app-sidebar:
    backgroundColor: "{colors.surface-app}"
    width: "264px"
    padding: "0 12px"
  app-nav-item:
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
    typography: "{typography.body}"
  app-nav-item-current:
    backgroundColor: "#ebf2ef"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
  app-top-bar:
    backgroundColor: "{colors.surface}"
    height: "56px"
  app-bottom-tab:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    height: "56px"
  church-tile:
    rounded: "{rounded.md}"
    size: "32px"
  segment:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink}"
    padding: "0 14px"
    height: "44px"
  segment-current:
    backgroundColor: "#ebf2ef"
    textColor: "{colors.primary}"
  tab-underline:
    textColor: "{colors.muted}"
    padding: "0 4px"
    height: "44px"
  tab-underline-current:
    textColor: "{colors.ink}"
  occupancy-timeline:
    backgroundColor: "{colors.success-soft}"
    rounded: "{rounded.md}"
    height: "32px"
  tabla-time-tile:
    backgroundColor: "{colors.tabla-tile}"
    textColor: "{colors.tabla-ink}"
    rounded: "{rounded.tabla-tile}"
    padding: "6px 10px 4px"
    typography: "{typography.tabla-tile-figure}"
  tabla-time-tile-cancelled:
    backgroundColor: "transparent"
    textColor: "{colors.tabla-tile}"
    rounded: "{rounded.tabla-tile}"
  tabla-board-control:
    backgroundColor: "transparent"
    textColor: "{colors.tabla-tile}"
    rounded: "{rounded.tabla-control}"
    height: "44px"
  tabla-board-control-current:
    backgroundColor: "{colors.tabla-tile}"
    textColor: "{colors.tabla-ink}"
  ujsag-ribbon:
    backgroundColor: "{colors.ujsag-ink}"
    textColor: "{colors.ujsag-paper}"
    height: "46px"
    typography: "{typography.ujsag-fact}"
  ujsag-control-outline:
    backgroundColor: "transparent"
    textColor: "{colors.ujsag-ink}"
    rounded: "{rounded.ujsag-control}"
    height: "44px"
  ujsag-control-outline-active:
    backgroundColor: "{colors.ujsag-ink}"
    textColor: "{colors.ujsag-paper}"
  ujsag-fact:
    textColor: "{colors.ujsag-ink}"
    typography: "{typography.ujsag-fact}"
    padding: "8px 0 0"
---

# Design System: Churchy (product world)

<!-- Scope: Churchy's PRODUCT world (the `[data-ui="admin"]` variant, packages/themes/src/css/admin.css): the platform pages (`/`, `/belepes`, `/site-builder-info`, `/piszkozat/[token]`), onboarding (`/uj-egyhaz`), and the signed-in app and portals. The church public-site worlds are separate: Tábla (`[data-theme="tabla"]`, tabla.css) and Újság (`[data-theme="ujsag"]`, ujsag.css) are documented in the section "Church public-site worlds" below and use their own tokens, not these. The retired themes klasszikus, letisztult and kozossegi (retired 2026-12-04) have no stylesheet; stored configs that still carry them are mapped on read (see that section). The miniature church site inside the landing preview pictures a church page, so it deliberately stays light and does not follow the product tokens. -->
<!-- Merge 2026-12-01 (Phase 2 of the redesign): adds the signed-in app, Munkatér (`/munkater/*` is one app; website editing, formerly `/admin/*`, is its Weboldal section at `/munkater/weboldal`), derived from the shipped shell (apps/web/components/app/) and daily screens. Existing tokens unchanged. -->

## Overview

**Creative North Star: "The Well-Kept Office"**

Churchy's own chrome is the category standard for a website builder and workspace, played straight: the patterns a person who has used Linear, Notion, Squarespace, Planning Center or Stripe already trusts, executed with precision rather than novelty. The audience is a parish priest, office administrator or volunteer editor, often 55 or older, on an office PC or a phone. The world earns trust by being calm, legible and obviously working: the landing's first viewport is a real start form beside the product doing its job, not an illustration of it.

Hierarchy comes from space, weight and hairline rules, not from boxes. Sections are separated by full-width 1 px rules and by a step between the near-white page and the faintly sunken app canvas; lists are rows divided by hairlines; a container appears only when the content is a real object (the preview frame, the draft's call to action, a request). One deep green carries actions, current state and focus; everything else is green-tinted neutrals. Dark mode mirrors the light world one to one and is opt-in per surface.

The product carries no religious symbols and no church kitsch; that belongs to each church's own theme. Surfaces load straight into the task with no entrance choreography.

The signed-in app is one app, **Munkatér**: workspace and website editing (its _Weboldal_ section) share one sidebar on the Office Canvas, one jump-to search and one content field on Vestry White. The church appears only as its own name, monogram and colour in a small tile at the top of the sidebar; everything else is the product world.

**Key Characteristics:**

- Figtree only, 400 to 700, for headings, UI and data; tabular numerals for times and step numbers.
- Near-white green-tinted neutrals, ink text, one deep green accent; all text pairs reach 7:1.
- Small precise radii: 6 px controls, 8 px frames, 4 px status badges.
- Hairline rules and tonal bands instead of outlined cards.
- Hue-tinted shadows, reserved for objects that genuinely float.
- Every control at least 44 px tall; a 3 px focus outline in the accent.
- Light and dark as equals, dark enabled per surface with `data-scheme`.

## Colors

Tinted neutrals plus one accent: a quiet green-grey field where a single deep green does all the pointing.

### Primary

- **Parish Green** (#005f3f; dark #6ccea1): the one accent. Primary buttons, the current wizard step's rule, link text, step numbers, focus outline, caret, native checkbox and radio fill, text selection (24 % mix). Hover darkens it 14 % toward black in light, toward white in dark. Its soft tint (8 % over raised white, 12 % in dark) backs secondary buttons, ghost hover and selected rows.

### Neutral

- **Vestry White** (#fcfdfc): the page surface.
- **Paper White** (#ffffff): raised surfaces: inputs, the preview frame, cards, the outline button.
- **Sacristy Grey** (#f0f3f1): sunken surfaces: the preview's address bar, code blocks, neutral badges, disabled fields.
- **Office Canvas** (#f5f8f6): alternate full-width bands on the landing (features, FAQ) and the app canvas behind panels.
- **Ink** (#131a16): body and heading text, the heavy 2 px rule on "how it works" steps.
- **Slate Muted** (#414a45): leads, help text, captions, secondary nav links. Never on coloured grounds.
- **Hairline** (#dce1de): decorative rules between sections, list rows, privacy columns, header and footer edges.
- **Control Edge** (#7a837e): borders of inputs, checkboxes and the joined start bar; 3:1 against surface and sunken.
- **Night Inverse** (#0e1913) with **Inverse Text** (#e7ede9), **Inverse Muted** (#abb4af) and **Mint Inverse** (#86d9b0): the platform footer, the one dark band in light mode.

### Semantic

- **Danger** (#8f1d1d on #fcecea), **Success** (#1d5a2e on #e5f2e7), **Warning** (#6b4200 on #fcf0d2), **Info** (#164a7a on #e5edf7): status text on its own soft tint, always with an icon or words. Dark pairs: #f4a3a0/#3a1716, #9fd9ab/#14301c, #f2c879/#352608, #a6c8f0/#132538.

### Dark

- Surfaces #101412 (page), #161b18 (raised), #0b0e0c (sunken), #0d100e (canvas); text #e8ecea, muted #afb6b2; hairline #2a2f2d, control edge #707673; accent #6ccea1 with #07120d text on it. Shadows turn neutral black at higher opacity.

### Named Rules

**The One Green Rule.** The accent (#005f3f / #6ccea1) marks primary actions, current selection, links and focus only. `--c-accent` is the same green; there is no second brand colour, and the coloured glow under primary buttons (`--shadow-primary`) is switched off in this world.

**The Seven-to-One Rule.** Every text pair in light and dark reaches 7:1; control borders reach 3:1. A new neutral or semantic value ships only with both measured.

**The Opt-In Dark Rule.** Dark mode exists only where a surface sets `data-scheme="auto"` (follows the device) or `data-scheme="dark"` on its `AdminScope`. The app shell and platform pages set it; a standalone surface outside them stays light until its dark look has been reviewed.

**The Dark-Follows-The-Device Rule.** The signed-in app follows the device's colour scheme: the app shell's `AdminScope` carries `data-scheme="auto"` for Weboldal (`/munkater/weboldal`) and the rest of Munkatér (`/munkater`) alike, as do the platform pages. This was verified on full-page dark captures of both (Phase 3 for Weboldal, Phase 4 for Munkatér), so a new screen inherits dark mode and ships only with its own dark capture checked. Church previews are the exception inside dark: they picture the public site, so they keep the church's light theme, dimmed to 86 % (`data-site-miniature`).

**The Church Tile Rule.** Inside Munkatér the church's own primary colour appears in exactly one place: the 32 px monogram tile (6 px radius, 15 px bold initials) beside the church name. Its text colour is chosen by contrast (`readableTextOn(color, "#ffffff", "#131a16")`), never fixed. The church colour never tints navigation, buttons or current state; those stay Parish Green.

## Typography

**Display Font:** Figtree (with a metric-matched "Figtree Fallback" on local Arial/Liberation Sans, then system-ui)
**Body Font:** Figtree
**Label/Mono Font:** Figtree; tabular numerals (`tabular-nums`) for times, phone numbers and step numbers.

**Character:** One friendly, open geometric sans carrying everything from the 60 px landing headline to 14 px badges. Weight, size and tight negative tracking at display sizes do the work a second family would; latin-ext is self-hosted so ő and ű render at every weight.

### Hierarchy

- **Display** (700, clamp 38 to 60 px, line-height 1.05, tracking -0.025em, max 16ch, balanced): the landing hero headline only.
- **Headline** (700, 32 px, 40 px from lg on draft and onboarding pages, line-height 1.25, tracking -0.02em): page titles on sign-in, info, draft and onboarding pages.
- **Section** (600, 28 px rising to 32 px at lg, tracking -0.015em, balanced): landing section headings; app sub-sections use 22 px (`--fs-5`) or 24 to 30 px (`--fs-6`, tracking -0.01em) at 600.
- **Title** (600, 19 px, line-height 1.3): step titles, feature terms, example names, the hero lead at 400.
- **Body** (400, 17 px, line-height 1.55): running text; leads cap at 48 to 60ch, answers at 62ch, info pages at 68ch.
- **Caption** (400, 15 px): help text, privacy columns, example subtitles, figure captions, footer meta.
- **Label** (600, 17 px): field labels (above the field), the disclosure summary, button text (15 px on small buttons, 19 px on large).
- **Small** (600, 14 px): the smallest step, for badges in the preview frame's bar only.
- **App headings (Munkatér):** the page title is the Headline (700, 32 px, tracking -0.02em, line-height tight) with a muted 19 px lead or date below it; a section with tabs puts that title above the tabs and names each tab's view in a 22 px semibold H2; content blocks inside a page use 19 px semibold H2s.

### Named Rules

**The One Family Rule.** Figtree 400, 500, 600 and 700 are the only faces loaded for the product. No display serif, no second sans, no mono for UI data.

**The Weight-Not-Box Rule.** A heading separates itself by weight and size against the 17 px body, never by an icon above it, a coloured label above it or a box around it.

## Layout

A 1200 px content column (`--content-max: 75rem`) with gutters of 16 px, 24 px from 640 px and 32 px from 1024 px. Spacing is a 4 px grid (4 to 96 px) with four semantic rhythms: 8 px inline, 16 px stack, 20 px card padding, and section spacing of 48 px (64 px from 640 px). Landing sections sit 64 px apart, 96 px from lg.

The landing hero is two columns from lg (about 1.05 : 0.95, 64 px gap): headline, lead and start form left, the preview frame right. On phones the form comes first and the preview follows. The landing's content sections use a split from lg: heading and lead in a one-third column, content in two thirds, so a heading never floats over a grid. Short reading pages (sign-in at 28 rem, the robot info page at 68ch) are a single narrow centred column with left-aligned text. The header is sticky, 64 px tall, solid surface with a hairline bottom edge; anchor links appear from 768 px.

**The Split Heading Rule.** On wide screens a section's heading and lead sit in their own column beside the content; they never centre above a grid of equal cards.

### App shell (Munkatér)

From 1024 px the app is two columns: a 264 px sidebar (`16.5rem`) and the content column. The sidebar is sticky at full viewport height on the Office Canvas with a hairline right edge; its head (church tile, name, "Munkatér", the _Ugrás…_ search field) and its foot (_Weboldal megtekintése_, _Kilépés_) are pinned with hairlines and scroll padding (128 px) so a scrolled-to current item never hides under them. Groups sit 20 px apart; items 2 px apart. The content column is padded 40 px on the sides and top, 64 px at the bottom, and holds a centred field of at most 72 rem.

Below 1024 px a 56 px sticky top bar (church tile and name, a search icon button, a bordered menu button) replaces the sidebar, which opens as a drawer (`min(20rem, 86vw)`, overlay shadow, a 30 % ink scrim; Escape closes it and returns focus to the toggle). A bottom bar keeps up to four places one tap away; content gets 112 px of bottom padding to clear it.

The page header is a wrapping row: title and lead left, page actions right-aligned and bottom-aligned with the lead (gap 32 px across, 16 px down). On the _Ma_ screen the content splits from lg into a flexible main column and a 20 rem aside, 48 px apart.

**The Phone-Safe Grid Rule.** A grid that holds a wide table or other horizontally scrolling content declares `grid-cols-1` (or `minmax(0, …)` tracks) so its track can shrink, and every horizontal scroll wrapper is `relative` so absolutely positioned screen-reader-only content (a hidden caption) cannot widen the page. No screen scrolls sideways at 360 px.

## Elevation & Depth

Mostly flat. Depth is tonal (page, raised white, sunken grey, canvas bands, the dark footer) and drawn with hairlines. Shadows are hue-tinted green-black with real offsets and vary by role; in this world they appear on controls as a 1 px whisper and on one floating object per view at full strength.

### Shadow Vocabulary

- **Whisper** (`0 1px 1px rgb(14 25 19 / 0.06)`): buttons, inputs, the joined start bar, flat cards.
- **Card** (`0 1px 2px rgb(14 25 19 / 0.05), 0 2px 6px -2px rgb(14 25 19 / 0.07)`): the draft page's call-to-action panel and raised cards.
- **Raised** (`0 2px 4px -1px rgb(14 25 19 / 0.07), 0 10px 24px -8px rgb(14 25 19 / 0.14)`): the browser-framed preview on the landing and in the setup wizard, with a 1 px ring in the hairline colour.
- **Overlay** (`0 6px 16px -4px rgb(14 25 19 / 0.12), 0 24px 56px -16px rgb(14 25 19 / 0.28)`): dialogs, popovers, menus.

### Named Rules

**The One Floating Object Rule.** Per view, at most one object carries the raised shadow: the thing the visitor is meant to watch. Everything else rests on the surface.

**The No-Lift Rule.** Hover never moves anything here: `--motion-lift` and `--motion-lift-sm` are 0. Hover changes colour; press scales to 0.98.

## Shapes

Small, precise corners: 4 px (badges, the preview's address field, skeleton bars), 6 px (buttons, inputs, nav links, code blocks), 8 px (cards, the preview frame, disclosure panels, the joined start bar), 12 px (overlays). No pills except filter chips. Rules carry the structure: 1 px hairlines between rows, columns and sections; a 2 px ink rule above each "how it works" step and a 3 px rule above each wizard step (green when current, ink at 60 % when done, hairline when ahead).

## Components

### Buttons

Rectangular, confident, never pill-shaped.

- **Shape:** 6 px radius; at least 44 px tall (52 px large), icon-only buttons are 44 px squares.
- **Primary:** Parish Green fill, white text, semibold, 18 px horizontal padding, whisper shadow; hover darkens 14 %.
- **Secondary:** soft green tint fill, green text, no border.
- **Outline:** raised white, ink text, hairline border; hover strengthens the border to the control edge and deepens to the card shadow. Used for "Belépés" in the header.
- **Ghost:** transparent, green text; hover shows the soft tint.
- **Destructive:** danger fill, white text.
- **States:** press scales to 0.98 in 120 ms; disabled at 55 % opacity; loading keeps the label and grows a spinner into the gap before it (`aria-busy`).
- **Disabled switches instantly:** the button transitions only background, border, text colour, shadow, translate and scale; opacity is not transitioned, so entering or leaving the disabled state never fades.
- **Small (app rows and quick actions):** still 44 px tall, 16 px horizontal padding, 15 px text.

**The One Primary Rule.** One primary button per screen, in the page header (_Új esemény_, _Új kérés_). Actions repeated on every row of a list (_Foglalás_ on each room) are small outline buttons; shortcut actions in the _Ma_ header are outline too.

### Status badges

- **Style:** 4 px radius, 15 px semibold, 2 px by 10 px padding, semantic text on its soft tint.
- **State:** a status badge always pairs an icon with its text (check, clock, info, warning, danger); colour only reinforces.

### Cards / Containers

Demoted: a card exists only for a real object.

- **Corner Style:** 8 px.
- **Background:** raised white; tinted variant uses a 5 % green over white.
- **Shadow Strategy:** whisper (flat) or card (raised); see Elevation.
- **Border:** a 7 % ink hairline ring on flat cards, none on raised.
- **Internal Padding:** 20 px, 24 px from 640 px; the draft CTA panel 24 to 32 px.

### Inputs / Fields

- **Style:** raised white, 1 px control-edge border (#7a837e), 6 px radius, 44 px min height, 16 px horizontal padding, 17 px text, label above in 17 px semibold, help below in 15 px muted.
- **Focus:** border turns green, a 5 px soft green halo plus the global 3 px green outline at 2 px offset.
- **Error / Disabled:** danger border on a danger-soft fill with an icon-led message below; disabled on sunken grey.
- **Joined start bar (landing):** the address field and the primary button share one 8 px bordered bar with 6 px inner padding; the whole bar takes the focus outline (`focus-within`). Stacks vertically on phones.

### Navigation

- **Platform header:** wordmark "Churchy" in Figtree 700 at 22 px (no symbol), anchor links in 17 px medium muted with a 6 px hover tint, outline "Belépés" button. Sticky, solid, hairline bottom edge.
- **Footer:** the inverse band: wordmark, one-line tagline in inverse muted, links, a 20 % inverse-muted rule above the copyright line.
- **Wizard steps:** five columns topped by rules; number with tabular numerals, label from 640 px, current step semibold with a green rule and `aria-current="step"`.
- **App sidebar (Munkatér):** an unheaded first block (Ma, Naptár, Foglalás, Értesítések), then headed groups in fixed order: Liturgia és zene, Emberek, Ügyintézés, Weboldal, Beállítások, and a trailing group for any section not yet placed. Group headings are 14 px semibold muted, 12 px inset. Items are text-only 44 px rows, 17 px ink, 6 px radius, 12 px inset; hover takes the 4 % ink tint; the current item (`aria-current="page"`) takes the soft green fill, semibold, green text. The foot links are the same rows in muted. Sections come only from `filterNav()`/`can()` and module switches.
- **Jump-to search:** in the sidebar head a 44 px raised field-like button with a hairline border, a 16 px search icon, muted _Ugrás…_ and a ⌘K key hint (14 px, hairline-bordered, from lg); hover strengthens the border to the control edge. ⌘K / Ctrl+K opens it anywhere.
- **Phone bottom bar:** up to four text-only tabs in priority order (Ma, Naptár, Foglalás, Liturgia, HR, Hirdetések; the first four the actor has), 56 px tall, 15 px medium muted labels on one line, solid surface with a hairline top edge and the safe-area inset. The current tab turns semibold green with a 2 px green rule along its top edge.
- **Section tabs (underline):** a row of text tabs 24 px apart on a hairline bottom edge, scrolling sideways when it must. Each tab is 44 px tall, 17 px medium muted; the current one turns ink and semibold over a 2 px green underline that overlaps the hairline. An optional count sits in a 4 px sunken badge with tabular numerals. Never pill tabs.

### Command Palette

A dialog (overlay shadow, 12 px radius) holding a combobox over the shell's own navigation, so it can never offer a page the menu hides: a 48 px input (19 px text, control-edge border, green on focus), a 15 px muted hint, then a listbox of 44 px rows capped at half the viewport. Each row shows the page in medium ink and its group in 15 px muted on the right; the active row takes the soft green fill and green text. Matching ignores case and diacritics (`naptar` finds _Naptár_); arrow keys move, Enter opens.

### Joined Button Group / Segmented Switch

Related navigation shares one bordered control: a 6 px, overflow-clipped group with a control-edge (#7a837e) outer border on raised white, segments divided by 1 px hairlines. Each segment is at least 44 by 44 px, 14 px horizontal padding, 17 px medium ink, hover tint. As a view switch (Nap, Hét, Hónap, Napirend) the current segment takes the soft green fill, semibold, green text (`aria-current="page"`). Used for previous / today / next and for view switches; both are plain links, so they work without JavaScript.

### Hairline Blocks and Rows

The app's lists and page blocks are not cards. A block opens with a 1 px hairline top rule and 16 px above its 19 px semibold heading; an optional count sits beside the heading in a 4 px sunken badge with tabular numerals. Its rows are divided by hairlines, at least 44 px tall: the title in semibold ink, details in muted, status badges inline, a row action at the far right. A ticket row puts the reference number in 17 px muted tabular numerals before a 19 px semibold subject link that underlines on hover. A room row carries its name, location, a capacity badge and its row action on one wrapping line, its timeline below.

### Occupancy Timeline (signature)

A 32 px bar, 6 px radius, on the success-soft tint (free), with each booking laid on it as an absolutely placed 6 px-rounded fill: booked in ink at 70 %, pending in warning (#6b4200), a service in Parish Green. Hour ticks (14 px muted) sit below, then the same bookings as text rows with times, title and words-plus-badge status, so the bar is decorative (`aria-hidden`) and nothing depends on colour. A swatch legend follows the list: 12 px squares, 2 px radius, the free swatch ringed by a hairline, labels in 15 px muted.

### Disclosure

Native `<details>`: a 44 px summary row in 17 px semibold, chevron in muted that turns 180 degrees, content glides open where `::details-content` is supported. In the FAQ the plain variant sits between hairline rules; the card variant uses the 8 px tinted panel.

### Preview Frame (signature)

A browser-framed miniature of a church site: 8 px radius, raised shadow plus a hairline ring, a sunken bar with a 4 px address field (14 px muted text) and a status label, then the site itself, kept light and dimmed to 86 % brightness in dark mode. During a build its regions fill stage by stage from skeleton bars; at rest it is complete, with a visible "Példa" caption below it. It is the product proving itself, so it never becomes an illustration.

## Stage scheme

The surfaces that are used on a stage, at a music stand or on a projector desk (the projection controller `/munkater/vetites`, the projector screen and overlay under it, the chord sheet `/munkater/kotta`) are read in a dim room from arm's length or further, often with gloves or a guitar in hand. They get their own scheme on top of the product tokens: dim, low blue, large type, big targets, full-bleed.

### Stage and preparation

- **Stage routes** (`app/(stage)/munkater/`): `vetites/*` and `kotta`. They render with no app shell, so no menu is mounted behind them (not in the tab order, not in the accessibility tree). The layout `app/(stage)/munkater/layout.tsx` carries the same guard as the app's (anyone without a workspace section gets the no-access notice; each page still checks its module and `can()`), the music toasts and one dark `AdminScope`. The URLs are the app's own; a route group only picks the layout.
- **Preparation pages** (`/munkater/proba`, `/vetitesi-temak`, `/keverpult`, the song list `/enektar`, the event editor) stay in the app shell in the normal light/auto scheme. They are done at a desk, with a keyboard and daylight.
- Every stage page has its own way out: the close button of the controller and of the chord sheet, and the "Események" link of the pages that cannot open. The projector screen and the overlay have none on purpose (nobody should see a button on the wall).
- A stage route never shows a light page, not even while it loads or when it finds nothing: the not-found and empty states sit on the stage ground.

### Ground

- The stage layout renders `AdminScope` with `data-scheme="dark"` and `data-stage`. The dark tokens also apply to the portal roots in `<body>` while a `[data-stage]` element is in the page (`body:has([data-stage]) > [data-base-ui-portal]` in `packages/themes/src/css/admin.css`), so dialogs, menus, popovers and drawers open dark as well, with no flash of light.
- **One ground:** the dark surface #101412 (`--c-surface`) everywhere: toolbar, controller, empty and error states, sheet frame. Raised parts use #161b18, sunken #0b0e0c, hairlines #2a2f2d, text #e8ecea, muted #afb6b2, the accent #6ccea1. No second dark, no warm brown.
- The projector screen and overlay are #000 by their nature (a projector shows black as no light).

### Type and targets (distance reading)

`app/stage.css`, scoped to `[data-stage]`:

- **Captions, labels, hints and secondary lines are at least 18 px:** `--text-xs` and `--text-sm` are 1.125 rem (line height 1.4 and 1.45), `--text-base` 1.25 rem, and `--fs-1` and `--fs-2` of the product scale are 1.125 rem. Section titles keep the product scale (22 px and up).
- **Big targets, at least 48 px:** `--control-h-sm` and `--control-h-md` are 3 rem and `--control-h-lg` 3.5 rem, so every button, select and input is 48 px or more. The setlist rows of the controller are `min-h-12`; the Bible book grid and the chapter grid are `min-h-12` with 72 px and 52 px minimum cells.
- **Phones (360 to 412 px):** nothing scrolls sideways. The previews stack, the display settings wrap as lines, the setlist rows are full width, selects shrink to their box, the title of the controller and of the chord sheet has a row of its own.

### Chord sheet scale

- The sheet is read from a distance, so its text starts large and the size is the user's to change. A sheet the user has not sized starts at 175 % on a computer (lyrics 28 px, the meta line about 22 px), 150 % on a tablet and 130 % on a phone (`DEFAULT_SHEET_SIZES` in `kotta/sheet-settings.ts`, each one a step of the Smaller and Larger buttons). The size is stored only when the user sets it, so an unsized sheet follows the device's default.
- On the stage scheme the meta line, the section labels and the notes of the sheet never go below 18 px, whatever the size (`max(0.8em, 18px)` in `chord-sheet.tsx`); print is unchanged.
- The size controls, pinch zoom and the per-song size stay as they were.

### Offline

- A stage page that is already loaded stays as it is when the connection drops: the same dark ground, what the device already has, and a notice at the bottom (`OfflineBar`, "Nincs internetkapcsolat…") that moves the toasts above it.
- **Known gap:** a stage route that is opened while the device is offline (a cold load) shows the browser's own error page, which is light. The service worker is push-only, with no fetch handler; an offline shell or a cache of the stage routes is a follow-up.

### Paper dimming

The paper is the brightest thing in a dim room, so it is dimmed (`app/stage.css`):

| Paper  | Before (light) | Stage       | Ink / muted / chord contrast on it |
| ------ | -------------- | ----------- | ---------------------------------- |
| White  | 255 255 255    | 209 209 209 | 12.3 / 6.5 / 6.5                   |
| Tinted | 249 239 218    | 203 195 178 | 10.4 / 5.8 / 5.6                   |

- Both are what `brightness(.82)` gives the light paper; the ink, muted and chord colours are darkened so the contrast stays at 4.5:1 or more (measured in OKLCH to sRGB, WCAG 2.x).
- Pictures cannot take new colours: every `canvas` and `img` on the sheet (PDF pages, scanned scores, images) gets `filter: brightness(.82)`.
- The highlighter marks keep their colours and multiply onto the dimmed paper.
- The user's own choice of paper (white or tinted) stays. There is no dimming toggle yet; adding one means a sheet setting next to the paper choice.

## Church public-site worlds

Each church's public site is built in one of two worlds, chosen by `siteConfig.theme.themeId` (`tabla` or `ujsag`). They are not the product world: they use their own stylesheets (`packages/themes/src/css/tabla.css`, `ujsag.css`) scoped by `[data-theme]`, their own tokens (the frontmatter keys prefixed `tabla-` and `ujsag-`) and their own fonts, and the product's Figtree, green and 6 px radii never appear on a church page. Both were derived from the shipped stylesheets and components and checked against the final captures (Tábla: `apps/web/.impeccable/review/phase6c/`, print in `print-fix/`; Újság: `phase7b/`). Where a surface brief and the build disagree, the build is recorded here (see "Brief versus build").

### Shared machinery

- **Selection and structure.** `publicThemeStructure()` (`apps/web/server/public-theme.ts`, memoized per request) maps the site's `themeId` to `board` (Tábla), `bulletin` (Újság) or `default` (anything else). The header, page titles, home and schedule components branch on it, so the two worlds differ in structure, not only in tokens. `isBoardSite()` and `isBulletinSite()` are thin wrappers.
- **Customisable versus fixed.** Two colours are the church's own: the primary (Tábla: the board; Újság: the ink) and the accent (Tábla: the marker; Újság: the spot), plus the logo in the masthead. Everything else is fixed: corners (the stored radius step is ignored; both worlds cut square), fonts, rules, shadows, the state-mark vocabulary and the neutrals. The runtime (`themeToCssVars()` in `packages/themes/src/css.ts`) writes `--c-primary`, `--c-accent`, their derived pairs and the font stacks; the stylesheet values equal the registry defaults (a unit test enforces it).
- **Contrast validator** (`validateThemeConfig()` in `packages/themes/src/config.ts`). It returns an issue with the nearest passing shade as a suggestion, so a failing colour is never saved as is:
  - Both worlds: the primary must reach 4.5:1 against the page surface and carry a readable foreground (the lower of the two ratios counts).
  - Újság: the primary must reach 7:1 (AAA), because all text is printed in the ink; the accent must reach 3:1 against the paper, because it is only a mark.
  - Tábla: the accent must reach 3:1 against the primary (the board), because the marker rings the next tile on the board.
  - Derived, so never validated by hand: `--c-accent-text` (the accent darkened or lightened to 4.5:1 on the sunken surface, for small text on the light ground), `--c-accent-on-primary` (the accent shifted to 4.5:1 on the primary, for text on the board, the ribbon and the footer), and Újság's `--c-muted` (the ink pulled 12 % towards the paper, never below AA).
- **Stored-config mapping** (`packages/themes/src/migrate.ts`, `migrateStoredTheme()`, pure, on every read). The retired ids `klasszikus`, `letisztult`, `kozossegi` become `ujsag` for a community-led denomination (`COMMUNITY_LED_DENOMINATIONS`: the Baptist preset `bapt`) and `tabla` for every other one; without a known denomination `kozossegi` becomes `ujsag` and the others `tabla`; an unknown id becomes `tabla`. A retired or unknown font pairing and the radius step become the new theme's defaults (`board` / `bulletin`, radius `none`). The church's colours are kept but run through the validator, so a failing one is replaced by the suggested shade. A config already on a launch theme is returned unchanged. Hero style is kept when valid.
- **Shared rules.** Corners are square (Tábla 2 to 4 px, Újság 0 to 2 px); depth is rules and tone, not shadow (Tábla keeps one inset slot edge and overlay lift; Újság has no shadow at all); boxes become ruled sections (the `rounded-card.bg-surface-raised` of the public pages is restyled to a rule above, no frame, no fill, no padding at the sides); nothing lifts on hover (`--motion-lift` is 0); state is a mark and a written word, never a colour alone; the church page carries no religious symbol in its chrome (the placeholder church illustration is hidden in Tábla, social links are written words, availability ticks are marker squares); times use tabular lining numerals; the footer closes the page as a square band of the church's primary.

### Tábla ("The Hymn Board", theme A, schedule-led)

**Creative North Star: "The Hymn Board".** Service times are set like hymn numbers: large pale slot tiles on a flat painted board, read from across the room. The board sits at the top of every page (the home's first viewport answers "when is the next service?"), and below it the page is a near-white ground of ruled columns. Four colours carry everything and are used with total commitment: the board, the tile, the ink and one marker. It is used by schedule-led denominations (the Catholic, Lutheran and Reformed defaults).

**Key Characteristics:**

- Flat paint: no texture, no gradient, no shadow except the tile's 2 px slot edge and the lift of overlays.
- One barlow board voice (uppercase lockup, tiles, headings, labels) against one book face for reading.
- Rails, not boxes; state is a mark on the tile plus the written word.
- The board is dark and edge to edge; the rest of the page is light.

#### Colors (Tábla)

- **Board** (`tabla-board`, #1f2a26): the church's primary, a green-black. The masthead, the schedule board, page hero bands and the footer. Customisable.
- **Tile** (`tabla-tile`, #f7f6f2): near-white; the page ground and the time tiles. Raised #fbfbf9 and sunken #ecebe5 are its only steps.
- **Ink** (`tabla-ink`, #16181a): all text on the light ground, and tile figures. Muted #4a4f52 for secondary text.
- **Marker** (`tabla-marker`, #e8502f): the church's accent, vermilion. It rings the next tile, frames an extra one, strikes a cancelled one, and fills the small squares (today, changed time, availability). Customisable; must reach 3:1 on the board. As written text it is `tabla-marker-text` (#ba4026) on the light ground and `tabla-marker-on-board` (#eb6346) on the board.
- **Rail** (`tabla-rail`, #d9d8d0): hairlines on the light ground; on the board, rails are the board text mixed 22 % into the board. Focus is #1b4f9c on the light ground and the board text colour on the board. Status colours (#a1261b, #2b6a3a, #7a4e00, #1f5282 on their soft grounds) exist for forms and alerts; the schedule does not use them to mark state.

**The Roles-Turn-Around Rule.** Inside `[data-board]` the page's roles invert: text is board text, the primary is the tile, controls are outlined tiles, the accent text is the board mark. A component placed in the board needs no variant.

**The Marker Is Not A Hue Rule.** The marker colour never carries meaning alone; each use is a shape (ring, strike, notch, double frame, square) with its word beside it.

#### Typography (Tábla)

- **Heading and board face:** Barlow Semi Condensed (500, 600, 700; with its size-adjusted fallback face), upright, no tracking at heading sizes, `text-wrap: balance`. Section titles 1.625rem / 600, card titles 1.25rem / 600.
- **Reading face:** Literata (400, 600), for announcements, news and body text, at the product body size (1.0625rem) and a 62 to 68ch measure (`--measure` 68ch).
- **Lockup:** the church name as a two-line uppercase lockup (bold, tracking 0.04em, 19 to 22 px) split by `mastheadLockup()` into the name and what kind of community it is; user names are never suffixed with generated text.
- **Tile figures:** Barlow 700, tabular lining numerals; the large tile is 2rem on phones and 3.25rem (52 px) from `sm`, the medium tile 1.5rem and 2rem, the small tile 22 px.
- **Labels** (category, today, status, changed): Barlow 600 to 700, 0.8125rem, uppercase, tracking 0.06em, written, never in a chip.
- **Announcement sheet:** numbered lines, the numeral in Barlow 700 at 1.5rem, the text in Literata.

#### Layout (Tábla)

The board owns the top of the page. On the home, the masthead (lockup left, navigation right on a hairline rail), the page title and the rails `Ma` / `Holnap` / `Változás` are one `data-board="bleed"` block: the colour reaches the window edges from inside the centred 75rem column through a 100vmax spread shadow and a clip-path. Each rail row is a label at left and a row of time tiles with place and type beside them; "Az egész hét" unfolds the week in place (a `details`, no JavaScript). Away from the home the masthead shows the next service as a small tile. Below the board the near-white ground holds the announcement sheet (62 to 68ch) with earlier Sundays in a narrow aside, then news and events in two ruled columns, the map and the footer.

#### Elevation and Shapes (Tábla)

Flat. Shadow utilities are switched off on the church page; only overlays lift (`0 10px 28px -8px rgb(22 24 26 / .28)`). Corners: tiles and badges 2 px, controls and buttons 3 px, cards and overlays 4 px, images 2 px; boxes are replaced by a 1 px ink rule above (cards) or a 2 px ink rule (event dates, today's row).

#### The state-mark vocabulary (Tábla)

| State                 | Mark                                                                                | Written beside it                                                        |
| --------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Next service          | 3 px marker ring, 3 px offset, on the tile                                          | "a következő" under it                                                   |
| Cancelled             | hollow tile, 1 px outline, figure struck through in the marker (0.09em)             | the reason, with the date                                                |
| Changed (modified)    | tile with the top-right corner notched (0.7rem cut)                                 | the date, the word, the reason, and the regular time it replaces, struck |
| Extra (added)         | 3 px double frame in the marker                                                     | a "+" and the date                                                       |
| Past                  | regular tile at 70 % opacity                                                        | none                                                                     |
| Today / status        | a 0.5 rem marker square before the uppercase word; closed is a 2 px outlined square | the word                                                                 |
| Changed time in lists | a notched marker square before "Módosított időpont"                                 | the word                                                                 |

#### Components and signature devices (Tábla)

- **Board bleed.** The full-width board that holds masthead, title and the Ma / Holnap / Változás rails; the church's primary shows from window edge to window edge and the same board closes the page as the footer.
- **Time tile.** A matt pale slot with a flat 2 px darker bottom edge (the slot edge), the figure in Barlow 700. Tiles do not float and have no hover state.
- **Board controls.** Outlined buttons with 3 px corners, Barlow 600, a 1 px board-muted line; the current one is a solid tile. On the light ground the secondary button is a 1 px ink outline with the same face.
- **Announcement sheet.** Numbered lines on 24 % ink rails in the reading face.
- **Month and list switch.** Joined segments in a 1 px ink outline; the current one is solid ink with tile text.
- **Event date.** A numeral (2rem, Barlow 700) over the uppercase weekday on a 2 px ink rule, not a filled block.
- **Quotes.** A top ink hairline and italic reading face; no side stripe.

#### Print (Tábla)

The board prints as black on white (`--board` #fff, text #000, rails #999, marks #000, no bleed, no fill). Tiles are 1 px black outlined boxes with no fill, no ring and no notch (the state words carry the meaning); the page ground is white. The schedule's week fits one A4 page (`[data-print-page]`): 10 pt text, 12 pt tiles, a 22 pt title, rows kept unbroken. The captures in `print-fix/` (with and without background graphics) are identical in tone: nothing depends on a printed background.

#### Do's and Don'ts (Tábla)

**Do:**

- **Do** show the next service on the board in the first viewport, ringed, with the place and type beside it.
- **Do** mark every exception with its shape and its word, and show the regular time it replaces, struck.
- **Do** keep the board edge to edge and let it close the page as the footer.
- **Do** separate lists with 1 px rails and one 1 px or 2 px ink rule above a column; align text to the rule and heading above it.
- **Do** write social links, availability and today as words and marker squares.

**Don't:**

- **Don't** use grey fills, tinted chips, tinted rows or card backgrounds: tiles are pale or hollow, everything else is paper.
- **Don't** use pills; status, category and today are written labels, and chips are not rounded.
- **Don't** put a coloured side stripe on a quote, card or alert; a rule goes above.
- **Don't** put symbols in the chrome: no cross or placeholder church illustration, no social glyphs, no green check; the Reformed preset is aniconic and the theme is the same for all.
- **Don't** put a kicker above a card title; its category line sits under it as a quiet label.
- **Don't** add shadows, glows, gradients or hover lift, or let the marker carry state as colour alone.
- **Don't** offer the corner radius step; a number tile is cut square.

### Újság ("The Riso Bulletin", theme B, community-led)

**Creative North Star: "The Riso Bulletin".** The site is the congregation's own two-colour newsletter, printed on a risograph in the church office: a front page that leads with the week's gathering, dated listings like a newspaper column, and the service times on an ink ribbon at the very top. Two inks on warm paper; one lead story, never a grid of equal cards. It is used by community-led denominations (the Baptist, Pentecostal and free-church defaults) and must read as a different church site from Tábla, not a recolour.

**Key Characteristics:**

- Two inks on warm paper: all text is ink, the spot is for marks, rules, blocks and large display only.
- A heavy display grotesque for people and invitations, a wide mono for facts.
- Heavy 3 px ink rules between sections, 1.5 px rules between rows; no cards, shadows or gradients.
- State is mono capitals in the spot with the regular time struck in ink; today is a spot bar.

#### Colors (Újság)

- **Paper** (`ujsag-paper`, #f3efe6): the page. Raised #f8f5ee (form fields) and sunken #e9e4d8.
- **Ink** (`ujsag-ink`, #1b2a6b): the church's primary, a navy. All text, rules, outlines, the ribbon and the footer band. Customisable; must reach 7:1 on paper. Secondary text is `ujsag-muted` (#35427a, derived: the ink pulled 12 % towards the paper).
- **Spot** (`ujsag-spot`, #ee2a86): the church's accent, a fluorescent pink. Bars, underlines, the overprint block, large display. Customisable; must reach 3:1 on paper. Black is the text colour on a spot block (`ujsag-spot-contrast`). As small text it is `ujsag-spot-text` (#be226b) on paper and `ujsag-spot-on-ink` (#f364a7) on the ink.
- Rules and outlines are the ink; list rules may be the ink mixed 34 % into paper. Focus is a 3 px ink ring with a 3 px paper gap, and a spot-on-ink ring on the ribbon and footer. Status colours exist for forms and alerts only.

**The Spot Is Never Body Text Rule.** On paper the spot is a mark. Small spot-coloured words use the derived text shade, and nothing is set in the raw spot below display size.

**The One Overprint Rule.** Spot multiplied over ink (the riso third tone) appears at most once per page: on the home it is the day-numeral stamp, and no other component on that page overprints.

#### Typography (Újság)

- **One family for headlines and reading:** Bricolage Grotesque (variable, optical-size axis), headings 800 with tracking -0.03em (h3 and h4 -0.015em), body 400 at 1.0625rem.
- **Mono for facts:** Martian Mono (`--font-mono`, a theme token, not part of the stored pairing) for times, dates, places, metadata, the ribbon, status words and the announcement numerals. Uppercase at 0.75 to 0.9375rem, no tracking.
- **Scale as built:** lead headline `clamp(2.75rem, 1.5rem + 5.4vw, 4.75rem)` / 800 / 0.92; masthead lockup `clamp(2.25rem, 1.35rem + 3.9vw, 4rem)` / 800 / 0.86 (two lines, the descriptor line in the spot text colour, with the address); section titles 1.875rem; listing day numerals 2.75rem / 800; the stamp numeral 7.25rem / 800 / -0.06em.
- **Links:** ink, underlined with a 2 px spot bar (4 px on hover).

#### Layout (Újság)

Order top to bottom: the service ribbon (full-width ink band, mono, labels MA / HOLNAP / weekday in the spot-on-ink colour, "Teljes alkalomrend" link, at least 46 px tall on desktop, two lines at most on phones); the masthead (lockup, navigation right, on a 3 px ink rule; a `details` menu on phones); the front page, split by a 3 px vertical ink rule into the lead gathering at left (headline, a two-line lead, then when / time / where as mono facts under short spot bars) and "Következő alkalmak" at right (4 to 5 dated rows: numeral, mono weekday, title, mono time and place); under both, the regular gatherings as a row of short columns grouped by category ("Rendszeres alkalmaink"); then the service listing, announcements (sheet and earlier Sundays), news as bulletin columns separated by vertical ink rules, the people row, the map and the ink footer band. Sections are separated by full-width 3 px rules; list rows by 1.5 px rules. On phones everything stacks: ribbon, lockup, menu, lead headline, list.

#### Elevation and Shapes (Újság)

No shadows at all (`--shadow-*` are none; print has no shadows). Corners are square: 0 for cards, images, badges, tiles and overlays; 2 px for buttons and fields. Controls are outlines, not fills.

#### The state-mark vocabulary (Újság)

| State         | Mark                                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Cancelled     | the time and the title struck through in ink (2 px), and the word in mono capitals in the spot text colour                              |
| Changed       | the word and date in mono capitals in the spot text colour, the new time plain and the regular time struck in ink beside it             |
| Next service  | the time sits on a spot bar (the `bulletin-today` highlighter, `inset 0 -0.38em 0`) and "a következő" is written in the mono facts line |
| Today         | a spot underline bar under the written word (`inset 0 -0.38em 0` to `-0.45em`), or a 3 px spot bar under today's table row              |
| Open / closed | a spot square; closed is a 2 px outlined square                                                                                         |
| Label tones   | `primary` and `accent` are a spot bar under the mono word; `warning` and `danger` are the word in spot text; nothing is a chip          |

#### Components and signature devices (Újság)

- **Service ribbon.** The ink band above the masthead on every page: the answer to "when is the next service?" before anything else. Plain text and a link; no JavaScript, no state.
- **Overprint stamp.** The one overprint of the home: the lead gathering's day numeral (7.25rem, ink, multiplied) over a spot block offset 0.4 rem behind it, an ink plate printed out of register, with a mono caption.
- **Duotone images.** Pictures are grayscale with contrast 1.15, a spot layer multiplied over them and an ink floor lightened under them: ink in the shadows, spot in the lights. Pictures inside running text print in ink only. Zero images is the default and must look finished.
- **Mono fact.** A 3 px spot bar above a mono uppercase line (when, time, where).
- **Dated column row.** A heavy numeral over the mono weekday, the title and a mono time-and-place line, on a 1.5 px ink rule.
- **Outline controls.** Secondary and outline buttons are a 2 px ink outline on paper; hover, pressed or current is the ink fill with paper text; ghost is text with a 3 px spot underline. Fields have a 2 px ink border on the raised paper. Filter chips are square 2 px ink outlines in mono capitals.
- **Tables and the month grid.** A 3 px ink rule under the head, 1.5 px row rules, no tint; the month grid is a ruled table from 768 px and dated rows below.
- **Announcement sheet.** Numbered lines (two-digit mono numerals) on 1.5 px ink rules.
- **Avatars and icon tiles.** An ink-outlined square with an 800-weight initial, no tint.

#### Print (Újság)

Paper is white, ink and spot both print black (`--c-primary`, `--c-text`, `--c-accent` #000, muted #333), the ribbon loses its fill and becomes a 2 px black rule, and the overprint, the stamp's block and the duotone layers are not printed. Today's bar becomes a 2 pt underline. The schedule's week fits one A4 page in two columns (`.bulletin-week`, 10 pt, 24 pt title, rows unbroken).

#### Do's and Don'ts (Újság)

**Do:**

- **Do** lead the front page with one lead gathering; build "community" from events, categories, recurring events, news, announcements and staff, and never invent group data.
- **Do** set every fact (time, date, place, category) in mono and every invitation or name in the grotesque.
- **Do** write state in mono capitals, strike the regular time in ink, and mark today and the next service with a spot bar.
- **Do** separate with ink rules (3 px between sections, 1.5 px between rows) and let outlines, not fills, make controls.
- **Do** print images as duotone, and let a page with no images stand finished.

**Don't:**

- **Don't** use more than one overprint per page; the stamp is the home's, and no image, ribbon or list may multiply the spot over the ink beside it.
- **Don't** set body text or small text in the raw spot; use the derived spot text colour.
- **Don't** use grey fills, pills, chips, cards, shadows, gradients or side stripes; labels are mono words, controls are outlines.
- **Don't** build a grid of equal event cards or lead with a photo hero.
- **Don't** put symbols in the chrome (no religious marks; social links keep their small glyphs only where the footer shows them, on the ink band).
- **Don't** make the church's ink lighter than 7:1 on paper, or the spot lighter than 3:1.

### Brief versus build

Where the surface briefs and the shipped build differ, this document follows the build. Tábla: the brief names the marker #c23b22 and 2 px corners; the build defaults the marker to #e8502f (with #ba4026 as its small-text shade) and has 2, 3 and 4 px corners by role, and the large tile figure is 2rem on phones, not 40 px. Újság: the brief names the spot #ff5aa5; the build defaults to #ee2a86, and the brief's 56 to 64 px lockup is `clamp(2.25rem, …, 4rem)`.

## Do's and Don'ts

### Do:

- **Do** scope every product surface with `AdminScope` (`data-ui="admin"`); the app shell sets `data-scheme="auto"`, so check every new screen in dark as well as light.
- **Do** keep the accent to actions, current state, links and focus; one primary button per view.
- **Do** group with whitespace, 1 px hairlines (#dce1de) and the canvas band (#f5f8f6); use a card only for a real object.
- **Do** keep every control at least 44 px tall and keep the 3 px green focus outline at 2 px offset.
- **Do** use tabular numerals for times, phone numbers and step numbers.
- **Do** show the product working (the live import, real screens with fictitious demo data) instead of describing it.
- **Do** write UI text in informal Hungarian (tegező) from `messages/hu.json`, with labels that name their action.
- **Do** open every Munkatér page with the 32 px bold title, a muted lead or date below it and the page's one primary action right-aligned; make repeated row actions small outline buttons.
- **Do** build app lists as hairline-ruled blocks and rows, and related navigation as one joined button group.
- **Do** keep wide tables in `grid-cols-1` / `minmax(0, …)` tracks inside a `relative` scroll wrapper, so no page scrolls sideways on a phone.
- **Do** show the church in Munkatér only as its name and its 32 px monogram tile in its own colour, with contrast-chosen text.

### Don't:

- **Don't** use Inter, Roboto, Open Sans or Arial as the primary face, any face on Impeccable's overused list, or a display serif anywhere in the product.
- **Don't** use purple, indigo or violet, cyan or acid green on dark, gradients on text or buttons, grey text on coloured grounds, or pure #000 as text.
- **Don't** build same-size icon-plus-heading-plus-text card grids, nest cards in cards, centre everything, or put a one-sided coloured bar on a rounded box.
- **Don't** put eyebrow or kicker labels above section headings, or number sections 01/02/03 unless they are real steps.
- **Don't** use decorative glass or blur, glows (the primary-button glow is off in this world), sparklines as decoration, or emoji and Unicode glyphs as icons; one icon set, one stroke.
- **Don't** add entrance choreography: `Reveal`/`Stagger` are disabled under `data-ui="admin"`, and hover never lifts.
- **Don't** use bounce or elastic easing for new motion; state changes run 120 to 320 ms and honour reduced motion.
- **Don't** put religious symbols, stained-glass gradients, parchment, doves or gold flourishes in Churchy's chrome.
- **Don't** fall back to unmodified shadcn or Tailwind default radius, spacing and shadows; use these tokens.
- **Don't** use pills for status; pills are for filter chips only.
- **Don't** add a second header bar above the content on desktop, pill tabs, or stacks of shadowed cards in Munkatér.
- **Don't** let the church colour reach navigation, buttons or current state, or enable dark mode in Munkatér before Phases 3 and 4 verify it.
