---
version: 1
slug: "app-platform-page-tsx"
primary_target: "app/(platform)/page.tsx"
related_targets: ["components/platform/public-builder/landing-start.tsx","components/platform/platform-header.tsx","components/platform/platform-footer.tsx"]
---

# Landing page (`/`, platform host)

Mode: Persuade. Phase 1 of `.scratch/redesign/spec.md`; this surface sets the product world. On phones the form comes first and the preview follows it (action-first; accepted in the first finish review).

- **Audience:** a parish priest, office administrator or volunteer editor (often 55+), on an office PC or a phone, deciding whether to try Churchy for their church.
- **Action:** paste the current website address and start the real import (working form in the first viewport).
- **Proof:** the import itself, streamed live into a miniature draft of a church site; the three demo church sites; plain answers about data. No invented customers, numbers or quotes.
- **Constraints:** tegező Hungarian from `messages/hu.json`; no religious symbols in Churchy chrome; Figtree, green accent, light and dark (data-scheme="auto"); NFR-01 performance (no images needed above the fold).
- **Untouched:** the start form's behaviour (proof-of-work, honeypot, attestation, privacy statements, error codes, draft redirect), test ids, section anchors.

## Direction contract

THESIS: The category standard for a website builder, played straight: a working start form beside the product doing its job. It refuses the illustrated hero (robots, church drawings), icon-card feature grids and entrance choreography.

OWN-WORLD: Near-white green-tinted neutrals, ink text #131a16, one deep green #005f3f for actions and focus; Figtree 400–700 only; 6 px controls, 8 px frames, hairline #dce1de rules instead of boxes; hue-tinted shadows only on the one floating object (the preview frame); dark mode mirrors it on #101412 with #6ccea1.

STORY: The visitor understands in one screen that pasting an address builds a correct, denomination-aware draft of their own site; they believe it because they watch the stages fill a real-looking draft (times, places, colours, the right terminology); they start the build or open a demo church.

FIRST VIEWPORT: Left column (about 55 %): H1 at 3.5–4rem Figtree 700, lead at 19 px, the address field and green "Vázlat készítése" button joined in one 56 px bar, attestation checkbox. The privacy statements ("Mit csinálunk, és mit nem?") sit in their own full-width band directly under the hero, four short columns at 15 px muted, starting at the desktop fold (amended after the first finish review: in the left column they doubled its height and unbalanced the preview; they stay on the page unhidden, before any other section). Right column: a browser-framed miniature church site (header, tagline, service table, address, colour, terminology) that assembles stage by stage during a build and rests complete when idle, with a visible "Példa" caption.

FORM: canon (standing exit chosen by the owner over the rolled direction); seed: a013851ea0ae76fc.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
