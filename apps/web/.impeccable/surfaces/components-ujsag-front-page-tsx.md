---
version: 1
slug: "components-ujsag-front-page-tsx"
primary_target: "components/ujsag/front-page.tsx"
related_targets: ["app/(public)/site-home/page.tsx","components/site-header.tsx","components/public/public-page-header.tsx","app/(public)/term/service-schedule/page.tsx","app/(public)/esemenyek/page.tsx","components/public/site-footer.tsx"]
---

# Church theme B: Újság (the riso bulletin)

Scope: every public church-site route when the church's theme is `ujsag` (Phase 7). Mode: Read, with the home as a community front page. Visitor: a member or newcomer of a community-led church (the Baptist demo), on a phone as often as not, asking "what's on this week, and where do I fit in?" and still "when is the next service?". Constraints are the same as theme A's:
- The next service is answerable in one screen within 10 s (G2).
- Schedule, announcements, contact and Impresszum are one tap away.
- No cookies; pages read without JavaScript.
- Zero photos must still look finished.
- Terminology comes from presets.
- No religious symbols in the theme's chrome (the Reformed preset is aniconic).
- The groups module does not exist yet (P1): "community" is built from what exists, namely events and their categories, recurring events, news, announcements and staff. Never invent group data.

## Direction contract

THESIS: The site is the congregation's own two-colour newsletter, printed on a risograph in the church office: a front page that leads with the week's gathering, dated listings, and the service times on a ribbon at the top. It refuses the photo hero, the card grid of events, and Tábla's dark board; it must read as a different church site, not a recolour.

OWN-WORLD:
- **Two inks on paper.**
  - Paper is warm off-white #f3efe6.
  - Ink is the church's primary, default navy #1b2a6b. All text is ink.
  - Spot is the church's accent, default fluorescent pink #ff5aa5. It is used for marks, rules, blocks and large display only. Never body text on paper; derive `--c-accent-text` by the contrast validator.
  - Where spot prints over ink-tinted areas, use `mix-blend-mode: multiply` so the overprint makes a third tone: the riso signature, used sparingly (one overprint per page at most).
- **Type.**
  - Bricolage Grotesque, a heavy display grotesque with tight negative tracking at display sizes, for headlines and body (optical size axis).
  - Martian Mono for times, dates, places and metadata: the typewriter-in-the-office voice.
- **Shapes and rules.**
  - Square corners (0–2 px).
  - Heavy 3 px ink rules divide sections; 1.5 px rules divide list rows. No shadows, no cards, no gradients.
- **Images.**
  - Images, when a church has them, are printed as duotone (ink and spot) via CSS: grayscale plus a multiply spot layer.
  - Zero images is the default and must look finished.
- **State.**
  - Changed or cancelled is written in mono capitals in the spot colour with the original time struck in ink.
  - "Today" is a spot underline bar.

STORY:
1. The visitor reads the service ribbon at the very top (today and next Sunday, in mono).
2. Sees the week's lead gathering set as the front-page headline, with when and where in mono under spot bars.
3. Scans the dated "Következő alkalmak" list beside it.
4. Finds the regular gatherings ("Rendszeres alkalmaink", from recurring events grouped by category) as a row of short columns.
5. Then reads news as bulletin columns, this Sunday's announcements, the people they will meet (staff), and how to get there.
6. The footer closes on an ink band.

FIRST VIEWPORT:
- **Service ribbon.** A full-width ink ribbon with the next services in mono, spot labels (MA / VASÁRNAP) and "Teljes alkalomrend →".
- **Masthead.**
  - The church name as a heavy two-line lockup, 56–64 px desktop, short name over the descriptor line set in spot, with the address.
  - Navigation right, sitting on a 3 px ink rule.
- **Front page.**
  - A two-column front page split by a 3 px vertical ink rule.
  - Left: the lead gathering (the next featured or next upcoming non-service event) as a 64–80 px headline, a two-line lead, and a when/time/where row of mono facts each under a short spot bar.
  - Right: "Következő alkalmak", 4–5 dated rows (big numeral day, mono weekday, title, mono time · place).
  - Under both: the regular-gatherings row.
- **Phones.** Ribbon (wrapping to two lines max), lockup, menu disclosure (details/summary), lead headline, then the list.

FORM: Riso bulletin (egyházközségi újság). Chosen by the owner from three rendered sketches on 2026-12-04 (`.impeccable/mocks/decision/theme-b/riso.png`; rejected: notice wall, invitation). Raises:
- The front page has one lead story, never a grid of equal cards.
- Mono is the voice of facts (times, places, dates), the grotesque is the voice of people and invitations.
- One overprint per page.
- Duotone images.
- Listings as a newspaper's dated column.
- Rules, not boxes.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

## Customization (contrast enforced)
- Ink colour (primary): must reach 7:1 on paper for body text, enforced by the validator.
- Spot colour (accent): must reach 3:1 against paper as a non-text mark, and against ink where it is used as text on the ribbon.
- Logo in the masthead; density.

## Open
- Done 2026-12-04: the old themes klasszikus, letisztult and kozossegi retired. Stored configs map to tabla (schedule-led churches: Catholic, Lutheran, Reformed defaults) or ujsag (community-led: Baptist, Pentecostal, free churches). The contract enum keeps accepting the old ids and maps them on read.
