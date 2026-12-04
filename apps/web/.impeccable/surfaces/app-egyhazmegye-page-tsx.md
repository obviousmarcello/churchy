---
version: 1
slug: "app-egyhazmegye-page-tsx"
primary_target: "app/egyhazmegye/page.tsx"
related_targets: ["components/app/org-frame.tsx","app/egyhazmegye/layout.tsx","app/egyhazmegye/kerelmek/page.tsx","app/egyhazmegye/kerelmek/[id]/page.tsx","app/egyhazmegye/tavollet/page.tsx"]
---

# Diocese portal (`/egyhazmegye/*`)

Mode: Operate. Phase 5 of `.scratch/redesign/spec.md`: the diocese portal on the shared app shell (`components/app/org-frame.tsx` over `app-shell.tsx`), plus the review fixes of the 2026-12-04 pass.

- **Scope:** the eight portal routes: overview, *Kérések* (list and ticket), *Távollétek*, *Jelentések*, *Plébániák*, *Sablonok*, *Munkatársak*. The Munkatér HR detail shares `components/hr/` and is touched only where the same defect applies.
- **Audience:** diocesan HR staff at an office PC, a few sessions a day; they read tables, open a ticket, answer or close it. Mostly 40+, some on phones between meetings.
- **Job:** find what is overdue or waiting, open the ticket, act or reply, and leave an audit-visible trace. Nothing else.
- **Constraints:** visibility from `can()` (`getOrgSections()`), mutations through `withPolicy`; no personal data (positions, not names, in absences); strings in `messages/hu.json`, tegező; dates only through `@churchy/hu` formats; every control at least 44 px; URLs and test hooks (`portal-requests`, `filter-parish`, `filter-status`, `ticket-actions`, `portal-absences`) unchanged.
- **Chosen structure:** the shell is not restyled. The *Kérések* filters are two joined `SegmentedNav` groups (hairline frame, current segment in the soft green fill), so the page has no solid primary of its own. The ticket's *Teendők* block appears only when a step exists; the thread shows date and time per message; the absence is one range (`jan. 13–19.`); data dates are long, timestamps are short date and time. *Távollétek* drops the *Ok* column unless the policy shows a reason on at least one row. Relative dates read date first, lower-case weekday (`dec. 2., szerda`), fixed in `@churchy/hu`.
- **Untouched:** the shell chrome, the overview worklist, the report tables, the public sites, the Munkatér HR list.
