# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

Layout: **single-context**. Churchy is a pnpm monorepo, but its domain truth is centralized in `docs/`.

## Before exploring, read these

- **`docs/01-PRD.md`**: _what_ and _why_; requirement IDs `FR-…`, `NFR-…`, `L-…`, `C-…`.
- **`docs/02-SDD.md`**: _how_; architecture, data model, security design. Existing ADRs are summarized in **§30 "Key decisions (ADR summary)"** as `ADR-NN`.
- **`docs/03-DELIVERABLES.md`**: deliverables `D-xx`, acceptance criteria, the hybrid delivery plan (§3) and the Definition of Done (§2).
- **`GLOSSARY.md`** at the repo root, if it exists.
- **`docs/adr/`**, if it exists: new ADRs written after the SDD summary. Read the ones that touch the area you're about to work in.

If `GLOSSARY.md` or `docs/adr/` don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved. If the docs and code disagree, the docs win (see `CLAUDE.md`).

## File structure

```
/
├── GLOSSARY.md              ← created lazily
├── docs/
│   ├── 01-PRD.md
│   ├── 02-SDD.md            ← §30: ADR-01 … ADR-NN summary
│   ├── 03-DELIVERABLES.md
│   └── adr/                 ← created lazily; continue numbering after the SDD's last ADR
├── apps/web/
└── packages/*
```

When a new ADR is written to `docs/adr/`, also add a one-line entry to SDD §30 so the summary stays complete.

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md` (or the PRD/SDD). Don't drift to synonyms the glossary explicitly avoids. Hungarian domain terms (e.g. `miserend`, _Munkatér_) are fine where there is no good English equivalent.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR (in SDD §30 or `docs/adr/`), surface it explicitly rather than silently overriding:

> _Contradicts ADR-20 (music module uses supabase-js), but worth reopening because…_
