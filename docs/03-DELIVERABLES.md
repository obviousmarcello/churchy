# Churchy — Measurable Deliverables

| | |
|---|---|
| **Document** | Deliverables breakdown & acceptance criteria |
| **Version** | 1.4 (draft) |
| **Date** | 2026-11-13 |
| **Changes in 1.4** | **Hybrid frontend-first delivery** (§3): clickable prototype on a mock data adapter in W1–W4, security core built in parallel from W2, backend added module by module in slices S1–S7; launch scope = MVP (P0); new prototype deliverables D-90 … D-92 (§4); DoD #9–#11; sections renumbered (§5–§17). |
| **Changes in 1.3** | Commercial deliverables for R1 GA: plans & free tier (D-87), billing with Barion & online invoicing (D-88), diocesan bulk deals (D-89); domain split in D-03/D-27; pilot clergy review presets (D-23, D-41); effort and agent allocation updated. |
| **Changes in 1.2** | Parallel delivery of R1 and R2 by Claude Code agents (§3: streams, dependencies, agent team, timeline, scenarios, human roles); diocesan HR portal deliverables D-84 … D-86; workspace plan tiers; resolved PRD questions reflected in D-02, D-51, D-53, D-57, D-64, D-77, D-78. |
| **Inputs** | [01-PRD.md](./01-PRD.md), [02-SDD.md](./02-SDD.md) |
| **Changes in 1.1** | Added Release 2 (internal workspace, *Munkatér*): milestones M5–M8 and M10, deliverables D-51 … D-83; former M5 renamed **M9**; traceability and quality gates extended. |

This document splits the PRD requirements into **deliverables** — units of work that can be demonstrated and verified against objective, measurable acceptance criteria. Each deliverable traces back to PRD requirement IDs and SDD sections.

---

## 1. How to read this document

- **ID** — `D-xx`, stable reference for planning tools and PRs.
- **Traces** — PRD requirement IDs covered (`FR`, `NFR`, `L`, `C`) and SDD section.
- **Acceptance criteria (AC)** — every criterion is binary (pass/fail) and checked by the stated **verification** method. A deliverable is done only when **all** its AC pass and the global Definition of Done (§2) is met.
- **Estimate** — human-equivalent person-days (pd) for one full-stack engineer; converted to Claude Code agent capacity in §3.3.
- **Priority** — inherited from the PRD, relative to its release (P0 = launch must-have, P1 = GA, P2 = post-GA).
- **Release** — **R1** public website (M0–M4, M9), **R2** internal workspace *Munkatér* (M5–M8, M10).
- **Milestones M0–M10 (§5–§15)** group deliverables by *feature area*. The *build order* follows the hybrid plan in §3: each deliverable's **UI part** is built in Phase A (MP0–MP2) and its **BE part** in a backend slice (S1–S7).

## 2. Global Definition of Done

Applies to every deliverable in addition to its own AC:

1. Code merged to `main` via reviewed PR; CI green (lint, typecheck, unit, integration, E2E).
2. All user-visible strings in `messages/hu.json`; no hard-coded Hungarian or English UI text in components (checked by lint rule).
3. New public and Munkatér (website editing, workspace) routes pass axe-core with **0 serious/critical** violations.
4. New domain logic has unit tests; overall domain coverage stays **≥ 80 %**.
5. No new high/critical vulnerabilities in dependency or image scans.
6. Feature works on the three demo tenants (Catholic, Reformed, Baptist) where applicable — for R2 including their seeded workspace data (staff, volunteers, teams, rooms, songs, plans, HR categories).
7. Docs updated (README/ADR/runbook) when behavior, config or operations change.
8. (R2) New tenant-owned tables have RLS policies and are covered by the isolation suite (D-03); new sensitive fields are encrypted per SDD §8.3 / §28.
9. **Both parts pass:** a deliverable is done only when its UI part *and* its BE part pass their acceptance criteria; progress is always reported per part (§3.1).
10. **Security before real data:** no module is opened to real users or real personal data until its BE part, tenant isolation (D-03), authentication (D-04) and — for requests, HR and diocesan access — encryption and access logging pass (§3.7).
11. **Contract tests:** every repository change keeps the mock and DB adapters passing the same contract suite (D-90).

## 3. Delivery plan — hybrid frontend-first

**Decision (2026-11-13):** the website (R1) and the workspace (R2) are built **in parallel** by **Claude Code agents** using a **hybrid frontend-first** approach (SDD ADR-19):

1. **Phase A — Clickable prototype (W1–W4):** all launch-scope screens are built for real, running against a **mock data adapter** with Hungarian demo data and a role switcher, so the product can be demoed from week 2.
2. **Phase B — Backend slices (W2–W8):** the mock adapter is replaced by the real database **one module at a time**. The **security core** (database, tenant isolation, authentication, server-side permissions, encryption) is built by a dedicated agent **from week 2, in parallel with Phase A** — it is never "added later".
3. **Phase C — Hardening & pilots (W9–W15):** quality gates, pentest, pilots, launch.

**Launch scope = the MVP:** all P0 deliverables and the P0 parts of mixed-priority deliverables. P1 deliverables of M0–M8 (D-40, D-56, D-62, D-69, D-70, D-75, D-76, D-77, D-86 and the P1 parts of D-29, D-59, D-61, D-64, D-67, D-72, D-73) move to the post-launch backlog together with M9 and M10.

### 3.1 UI and BE parts of a deliverable

Every deliverable is delivered in up to two parts:

- **UI part** — screens and interactions working against the mock adapter: layout, Hungarian copy, validation, permission-dependent visibility (using the real `can()` policy), empty/error/loading states, accessibility.
- **BE part** — the real adapter for that module (Postgres, storage, jobs, emails, external services) plus **all** acceptance criteria about persistence, security, server-side enforcement, performance on real data, concurrency and integrations.

Acceptance criteria in §5–§15 apply to the part they concern: criteria about screens and interaction belong to the UI part; criteria about data, security, integrations and performance belong to the BE part. **A deliverable is done only when both parts pass** — "demo-complete" is not "done" (DoD #9). Pure-logic deliverables (D-05, D-06, D-09 and the calculation parts of D-64, D-73) have no mock: they are built for real in Phase A.

### 3.2 Milestones

| Milestone | Phase | Weeks | Content | Exit criterion |
|---|---|---|---|---|
| **MP0 — Prototype foundation** | A | W1 | D-01, D-90, D-91, D-92; real pure logic D-05 (policy), D-06 (Hungarian formatting), D-09 (schedule engine); design system & *Klasszikus* theme (UI of D-08); presets data (D-23) | Password-protected demo URL live with 3 demo churches + 1 diocese and the role switcher |
| **MP1 — Public site demo** | A | W2 | UI of D-08 (3 themes), D-10 … D-17 | Public site of all 3 demo churches demoable in 3 themes on a phone |
| **MP2 — Full product demo** | A | W3–W4 | UI of admin (D-18 … D-27), requests & legal (D-28, D-29, D-31, D-32), onboarding (D-34), commercial (D-87 … D-89), workspace (D-51 … D-55, D-57 … D-61, D-63 … D-68), HR (D-71 … D-74), diocesan portal (D-84, D-85) | Every launch-scope screen demoable for every persona; usability round 1 can start |
| **S1 — Security core** | B | **W2–W4** (parallel to Phase A) | BE of D-02, D-03, D-04, D-07, D-30; server enforcement of D-05 | Isolation suite, auth, encryption green on staging |
| **S2 — Website content** | B | W5–W6 | BE of D-08 … D-26 and D-34 (content, schedule, media, publishing, caching, appearance, users, onboarding) | Public sites served from the DB; publish visible ≤ 60 s |
| **S3 — Pastoral requests & compliance** | B | W5–W6 | BE of D-28, D-29, D-31, D-32, D-33 | First real-data gate passed for requests |
| **S4 — Workspace core** | B | W5–W7 | BE of D-51 … D-55, D-57 … D-61 | Booking concurrency test green; push delivered |
| **S5 — Worship** | B | W6–W8 | BE of D-63 … D-68 | Attachments served only via signed URLs; plans persist |
| **S6 — HR & diocese** | B | W7–W8 | BE of D-71 … D-74, D-84, D-85 | Confidential & diocesan isolation tests green |
| **S7 — Commercial & domains** | B | W7–W8 | BE of D-27, D-87 … D-89 | Sandbox payment + invoice end-to-end |
| **H — Hardening** | C | W9 | D-34 timed trials, D-35 … D-39, automated parts of D-78 | **Code-complete**; all launch gates except pilots green |
| **R1 launch** | C | W10–W13 | D-41 (website pilot, 4 weeks) | **R1 GA end of W13** |
| **R2 launch** | C | W10–W15 | D-78 (workspace pilot, 6 weeks) | **R2 GA end of W15** |
| **Post-launch** | — | W14+ | P1 items listed above, M9, M10 | Per deliverable |

### 3.3 Effort

| Part | Effort |
|---|---|
| Phase A — prototype foundation + UI parts (incl. D-90 … D-92) | ≈ 125 pd |
| Phase B — security core + BE parts (incl. ≈ 10 pd rework allowance) | ≈ 160 pd |
| Phase C — hardening, pilots, launch gates | ≈ 35 pd |
| **MVP total** | **≈ 320 pd** (backend-first MVP would be ≈ 297 pd) |
| Post-launch backlog (P1 items of M0–M8, M9, M10) | ≈ 103 pd |

### 3.4 Cross-module dependencies

```mermaid
flowchart LR
    MP0[MP0 Prototype foundation<br/>D-01, D-90 contract, D-91 mock, D-92 demo<br/>real logic: D-05, D-06, D-09]
    MP0 --> MP1[MP1 Public site UI]
    MP0 --> MP2[MP2 Admin, workspace, HR, portal UI]
    MP0 --> S1[S1 Security core<br/>D-02, D-03, D-04, D-07, D-30]
    S1 --> S2[S2 Website content BE]
    S1 --> S3[S3 Requests BE]
    S1 --> S4[S4 Workspace core BE]
    S4 --> S5[S5 Worship BE]
    S3 --> S6[S6 HR & diocese BE]
    S4 --> S6
    S1 --> S7[S7 Commercial & domains BE]
    MP1 --> S2
    MP2 --> S4
    S2 & S3 & S5 & S6 & S7 --> H[H Hardening]
```

Rules:

1. The **data contract (D-90)** is fixed in W1 and changed only through reviewed PRs; mock and DB adapters must both pass its contract tests, so screens don't need rework when a module switches to the database.
2. A BE slice starts only after the UI of that module is accepted in a demo — feedback is incorporated before the backend hardens.
3. `packages/ui` and the design system are owned by the lead agent in MP0; other agents contribute through reviewed PRs.

### 3.5 Claude Code agent team

| Weeks | Lead / orchestrator | UI agents | Backend agents | QA & review | **Total** |
|---|:-:|:-:|:-:|:-:|:-:|
| W1 (MP0) | 1 | 2 | — | — | **3** |
| W2–W4 (MP1, MP2, S1) | 1 | 4 | 1 (security core) | 1 | **7** |
| W5–W8 (S2–S7) | 1 | 1 (demo feedback, UI fixes) | 4 | 1 | **7** |
| W9 (Hardening) | 1 | 1 | 3 | 1 | **6** |
| W10–W15 (pilots, post-launch backlog) | 1 | 1 | 1 | 1 | **3–4** |

**Responsibilities**

- **Lead:** backlog from this document, assignment along §3.4, `CLAUDE.md`, design system and shared packages, merges.
- **UI agents:** screens per deliverable against the mock adapter; in Phase B, feedback fixes and wiring.
- **Backend agents:** the security core, then one slice at a time; each slice switches its modules from the mock to the DB adapter.
- **QA & review:** first-pass review of every PR against its acceptance criteria; contract, E2E, visual, a11y, performance and load suites; demo data.

**Capacity check (expected case, 2 pd per agent-day):**

- **Phase A UI:** ≈ 125 pd needed. W1 gives 2 agents × 5 days × 2 = 20 pd; W2–W4 give 4 agents × 15 days × 2 = 120 pd; so 140 pd of capacity.
- **Security core:** ≈ 21 pd needed. 1 agent × 15 days × 2 gives 30 pd.
- **Phase B slices:** ≈ 139 pd needed. 4 agents × 20 days × 2 gives 160 pd.

**Working model** (unchanged):

- One deliverable part = one branch/worktree = one PR, with its acceptance criteria as a checklist.
- CI gates are the Definition of Done.
- The QA agent reviews first; a human approves every merge.
- A second human reviews security-sensitive PRs: auth, RLS, encryption, HR, diocesan access, payments.
- Agents have no production credentials.

**Throughput assumption:** 1 agent-day ≈ 2 human-pd (range 1–3). Measure it during MP0–MP1 and re-plan at the end of W2.

### 3.6 Timeline

| Weeks | Phase | Human & external work |
|---|---|---|
| W1 | MP0 | Open accounts (EU hosting, demo domain e.g. `demo.churchy.hu`, `churchy.hu` + neutral domain, email, Barion & invoicing test accounts); set indicative prices; recruit pilot churches (RC, Reformed, Lutheran, free church) and a pilot diocese; book lawyer and pentest |
| W2 | MP1 + S1 starts | **First demo**: public site to pilot candidates and the pilot diocese |
| W3–W4 | MP2 + S1 | Pilot clergy review presets **on the prototype** (W3–W5); full-product demo to the diocese (bulk deal); lawyer starts on legal templates |
| W4–W5 | S1 → S2 … | **Usability round 1 on the prototype** (editors, visitors, volunteers, worship leaders, HR handlers) |
| W5–W8 | S2 … S7 | Daily PR approval; lawyer review of privacy notices, retention defaults, terms (until W8) |
| W8–W9 | S7 → H | External pentest (website + workspace + diocesan portal); restore drill; usability round 2 (short confirmation) |
| W10–W13 | R1 pilot | 5 churches incl. ≥ 2 via the diocesan bulk deal → **R1 GA end of W13** |
| W10–W15 | R2 pilot | 3 churches incl. 1 diocesan link → **R2 GA end of W15** |

```mermaid
gantt
    title Churchy — hybrid frontend-first delivery (expected case)
    dateFormat  YYYY-MM-DD
    axisFormat  W%W
    section Phase A — prototype
    MP0 Prototype foundation           :mp0, 2027-01-04, 1w
    MP1 Public site demo               :mp1, after mp0, 1w
    MP2 Full product demo              :mp2, after mp1, 2w
    Demo-ready (public site)           :milestone, after mp1, 0d
    Demo-ready (everything)            :milestone, after mp2, 0d
    section Phase B — backend
    S1 Security core (parallel)        :s1, after mp0, 3w
    S2 Website content                 :s2, after s1, 2w
    S3 Requests & compliance           :s3, after s1, 2w
    S4 Workspace core                  :s4, after s1, 3w
    S5 Worship                         :s5, after s3, 3w
    S6 HR & diocese                    :s6, after s3, 2w
    S7 Commercial & domains            :s7, after s3, 2w
    section Phase C — launch
    Hardening (code-complete)          :h, after s5, 1w
    R1 pilot (4 weeks)                 :p1, after h, 4w
    R1 GA                              :milestone, after p1, 0d
    R2 pilot (6 weeks)                 :p2, after h, 6w
    R2 GA                              :milestone, after p2, 0d
```

**Scenarios**

| Scenario | Agent throughput | Full demo | Code-complete | R1 GA | R2 GA |
|---|---|---|---|---|---|
| Optimistic | 3 pd / agent-day | ~W3 | ~W7 | ~W11 | ~W13 |
| **Expected** | **2 pd / agent-day** | **~W4** | **~W9** | **~W13** | **~W15** |
| Conservative | 1 pd / agent-day | ~W7 | ~W15 | ~W19 | ~W21 |

From W9 onward the dates are set by people, not agents: the pentest, the lawyer and the 4- and 6-week pilots. The prototype helps here: demos from W2 speed up pilot recruitment and the diocesan deal, and the clergy review and first usability round move 4–5 weeks earlier than in a backend-first plan.

### 3.7 Rules for the hybrid approach

| # | Rule | Enforced by |
|---|---|---|
| 1 | **Contract first** — data types and repository interfaces fixed in W1; mock and DB adapters pass the same contract tests. | D-90; CI |
| 2 | **Real logic from day one** — schedule engine, permissions, leave and booking rules, Hungarian formatting are never mocked. | D-05, D-06, D-09; code review |
| 3 | **The prototype uses the real permission policy** — the server later enforces the same `can()` code. | D-05; policy tests |
| 4 | **No real personal data in the prototype** — demo banner, password protection, `noindex`, separate demo domain, no outbound email/push/payments. | D-92 |
| 5 | **Security before real data** — a module accepts real users only after its BE part passes, including tenant isolation, auth and (for requests, HR, diocesan access) encryption and access logging. | DoD #10; §17 gate |
| 6 | **Demo-complete ≠ done** — progress is reported per part (UI / BE); a deliverable counts as done only when both parts pass. | DoD #9; status reporting |
| 7 | **Fake the hard parts honestly** — the mock simulates latency, booking conflicts, upload failures, offline and email sending, so screens handle real behaviour. | D-91 |

### 3.8 Human roles still required

| Role | Involvement |
|---|---|
| **Product owner (you)** | Demos and feedback triage (W2–W5), prioritization, milestone acceptance, PR approvals — about 2–3 hours per working day. |
| **Second technical reviewer** (strongly recommended) | Security-sensitive PRs, mostly in S1, S3, S6, S7. |
| **Hungarian data-protection / employment lawyer** | Privacy notices, Impresszum, HR retention defaults, terms of service, processing agreement (D-31, D-78). |
| **Pilot churches' clergy** (Roman Catholic, Reformed, Lutheran, free church) | Review their preset on the prototype (D-23, D-66). Greek Catholic, Unitarian and general presets ship as *béta* until reviewed. |
| **Penetration testing firm** | One combined test in W8–W9 (D-37, D-78). |
| **Usability participants** | Round 1 on the prototype (W4–W5), short round 2 in W9: 5 editors (55+), 5 visitors, 5 volunteers, 3 worship leaders, 3 HR handlers (D-38, D-78). |
| **Pilot partners** | 5 churches for R1, 3 of them also for R2, and 1 diocese that also tests the bulk deal (D-41, D-78, D-89). |
| **Business decisions** | Indicative prices; terms of service; neutral domain name. |
| **Accounts & credentials** | EU hosting, managed Postgres, object storage, email provider, demo domain, neutral domain + `churchy.hu` DNS, error tracking, Barion (sandbox + live), online invoicing service (test + live). |

---

## 4. MP — Prototype foundation

### D-90 Data contract & data-access layer
- **Traces:** NFR-11, G4 · SDD §4.4 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. Zod schemas and TypeScript types for **100 %** of launch-scope entities, and one repository interface per module (e.g. `ScheduleRepo`, `AnnouncementRepo`, `BookingRepo`, `HrTicketRepo`), every method taking an explicit tenant/organization context.
  2. A contract test suite per repository; the mock adapter (D-91) passes 100 % of it in W1, and every DB adapter must pass 100 % before its slice is done.
  3. Adapter selection **per module** by configuration (`DATA_ADAPTER_<MODULE>=mock|db`); UI code never imports an adapter directly (lint rule).
  4. Switching the *news* module from mock to DB in S2 requires **0 changes** in UI code (verified in the S2 PR diff).
- **Verification:** CI contract tests; lint; S2 diff review.

### D-91 Mock adapter & Hungarian demo data
- **Traces:** SDD §4.4 · **Priority:** P0 · **Est.:** 6 pd
- **AC:**
  1. In-memory adapter implementing all repositories, isolated per demo session; a *Visszaállítás* (reset) action restores the seed data.
  2. Demo data: 3 churches (Catholic with 2 locations, Reformed, Baptist) and 1 diocese, each with full schedules incl. seasonal periods and exceptions, ≥ 10 news, ≥ 15 events, 4 weeks of announcements, ≥ 6 staff, ≥ 30 volunteers, ≥ 5 teams, ≥ 4 rooms, ≥ 40 songs, ≥ 8 service plans, ≥ 10 HR tickets across categories — all realistic Hungarian content and **entirely fictitious people**.
  3. Simulation switches: latency (0–2,000 ms), booking conflicts, upload failure, offline, payment failure — each used by at least one E2E test.
  4. *Kimenő levelek* (outbox) viewer shows every email/push that would have been sent, rendered with the real templates.
- **Verification:** contract tests; E2E with simulation switches.

### D-92 Demo mode & demo deployment
- **Traces:** C-03, C-04, NFR-06 · SDD §4.4, §18 · **Priority:** P0 · **Est.:** 3 pd
- **AC:**
  1. Role switcher with **≥ 10 personas**: *Látogató, Tulajdonos, Szerkesztő, Iroda, Plébános/Vezető, Önkéntes, Zenei vezető, Teremfelelős, HR-felelős, Egyházmegyei HR*; switching takes ≤ 2 clicks and changes menus and permissions via the real `can()`.
  2. Banner *„Bemutató — nem valós adatok”* on **100 %** of demo routes (automated test).
  3. Demo deployment is password-protected, `noindex`, on its own domain, and has **no** database, storage, email, push or payment credentials (configuration check in CI); 0 outbound calls to such providers (network test).
  4. Demo redeploys automatically from `main` and resets daily.
- **Verification:** E2E, CI configuration check, network test.

---

## 5. M0 — Foundations

> **Hybrid build order:** D-01, D-05 and D-06 are built in MP0 (W1); D-02, D-03, D-04 and D-07 form the **security core S1**, built in parallel from W2 (§3.2).

### D-01 Repository, tooling & CI pipeline
- **Traces:** NFR-05, NFR-11 · SDD §3, §18, §29 · **Priority:** P0 · **Est.:** 3 pd
- **AC:**
  1. Monorepo with the structure in SDD §29 and a `CLAUDE.md` describing conventions, commands and the PR/AC workflow for agents; `pnpm install && pnpm dev` starts the full local stack (app, Postgres, MinIO, Mailpit, Caddy) in **≤ 5 minutes** on a clean machine.
  2. CI runs lint, typecheck, unit, integration, build and dependency/image scans on every PR; median CI duration **≤ 10 minutes**.
  3. Merges to `main` deploy automatically to staging; production deploy requires manual approval.
- **Verification:** fresh-clone dry run by a second agent in a clean environment; CI logs.

### D-02 Database schema, migrations & seed data
- **Traces:** SDD §8 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. All P0 tables from SDD §8.2 exist via versioned Drizzle migrations; `migrate up` then `down` then `up` succeeds.
  2. The shared tables both streams depend on are created in their **final shape** (SDD ADR-16): `people` with workspace fields, `events` with `calendar_id` + `visibility`, `calendars`, `teams`, `team_members`.
  3. Text sort columns use `hu-HU-x-icu` collation; `hungarian` text-search config + `unaccent` installed.
  4. Seed script creates the **3 demo tenants** with ≥ 10 news, ≥ 15 events, 2 locations (Catholic), full schedules, 4 weeks of announcements, 6 staff, in Hungarian.
- **Verification:** migration CI job; seed run on staging.

### D-03 Tenant isolation (RLS) & tenant resolution
- **Traces:** NFR-05, FR-108 · SDD §4 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Every tenant-owned table has RLS enabled and a policy keyed on `app.tenant_id`; a CI check fails if a new tenant table lacks a policy.
  2. Automated isolation suite: for **100 %** of tenant tables, cross-tenant SELECT/INSERT/UPDATE/DELETE attempts return 0 rows / are rejected.
  3. Host → tenant resolution works for the neutral public subdomain, custom domain, `www.` variant (301 to primary), app domain `<slug>.churchy.hu` and unknown host (404); public hosts serve only public routes and set **no cookies**, app hosts serve only app routes (tests per host type); resolution overhead **≤ 5 ms p95** with warm cache.
- **Verification:** integration tests; middleware benchmark.

### D-04 Authentication & sessions
- **Traces:** FR-308, NFR-05 · SDD §13 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. Login via magic link (expires in 15 min, single use) and via password (Argon2id).
  2. Login, magic-link and reset endpoints rate-limited (≤ 5 attempts / 15 min / account + IP-hash); verified by test.
  3. Sessions are server-side revocable; "log out all devices" works; cookies `HttpOnly; Secure; SameSite=Lax`.
  4. All auth emails and screens in Hungarian.
- **Verification:** integration + E2E tests; manual security check.

### D-05 Permission policy module
- **Traces:** FR-307 · SDD §11.3 · **Priority:** P0 · **Est.:** 3 pd
- **AC:**
  1. `can(user, action, resource)` implements the full matrix in SDD §11.3.
  2. Unit test for **every cell** of the matrix (5 roles × all capabilities), including group-scoped access for *Csoportvezető*.
  3. Every server mutation calls the policy (enforced by a wrapper; lint/test fails on unwrapped actions).
- **Verification:** unit tests; code review checklist.

### D-06 Hungarian formatting library (`packages/hu`)
- **Traces:** L-02 … L-08 · SDD §5.3 · **Priority:** P0 · **Est.:** 2 pd
- **AC:**
  1. Functions for long/short dates (`2026. november 12., csütörtök`, `2026. 11. 12.`), times (`18:00`), weekday names (Monday-first), relative labels (*Ma, Holnap, Tegnap*), names (family-first with prefix), addresses, phone numbers (`+36 30 123 4567`), bank accounts (8-8-8 / 8-8), slugify without diacritics, article *a/az* selection for words and numbers.
  2. **≥ 60 test cases**, including *a/az* for numbers (1, 5, 10, 50, 100, 1000), digraph collation (`cs` after `c`, `zs` after `z`), and DST boundary dates.
- **Verification:** unit tests with ≥ 95 % coverage of the package.

### D-07 Observability & environments baseline
- **Traces:** NFR-07, NFR-12 · SDD §18 · **Priority:** P0 · **Est.:** 2 pd
- **AC:**
  1. Error tracking captures server and client errors on staging with tenant id tag and **no personal data** (verified by log review of 20 sample events).
  2. Structured JSON logs; uptime check on staging demo domains alerting within 5 minutes.
  3. Managed Postgres PITR enabled; a test restore to a new instance completes successfully.
- **Verification:** staging demo; restore drill record.

---

## 6. M1 — Public MVP

### D-08 Theme system & first theme (*Klasszikus*)
- **Traces:** FR-103, FR-104, NFR-04 · SDD §5.4, §16 · **Priority:** P0 · **Est.:** 6 pd
- **AC:**
  1. Design tokens as CSS custom properties; switching `themeId`/colors in config changes appearance **without rebuild** (verified on staging).
  2. Layout components (header, mobile menu, hero variants, cards, footer) render correctly at 360, 768, 1024, 1440 px (visual regression baselines approved).
  3. Self-hosted fonts with `latin-ext`; ő/Ő/ű/Ű render in the chosen font (visual test string).
  4. Skip link, visible focus, landmarks present; axe-core 0 serious/critical on all M1 routes.
- **Verification:** Playwright visual + axe tests.

### D-09 Service schedule engine (`packages/schedule`, `packages/calendar`)
- **Traces:** FR-002, FR-003, L-10 · SDD §9 · **Priority:** P0 · **Est.:** 8 pd
- **AC:**
  1. Resolves rules + periods (with priority and yearly recurrence) + exceptions (cancel/modify/add) per location for any date range ≤ 400 days.
  2. Supports nth-week-of-month rules (e.g. "first Friday"), seasonal periods, multiple locations.
  3. Easter computed correctly for **all years 1900–2100** (checked against a reference table); all moveable feasts and fixed Hungarian holidays listed in SDD §9.2 produced.
  4. All computations in `Europe/Budapest`; tests for last Sunday of March/October DST transitions.
  5. Line/branch coverage **≥ 90 %**; resolving one year for a 3-location tenant takes **≤ 50 ms**.
- **Verification:** unit tests + benchmark in CI.

### D-10 Home page with "next services"
- **Traces:** FR-001, G2 · SDD §7.1, §9.3 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Renders configured sections in configured order; disabled modules' sections are absent.
  2. "Next services" shows today/tomorrow (or next 3 within 14 days) with *Ma/Holnap* labels and upcoming exceptions; labels are correct after midnight without any edit (scheduled revalidation test with mocked clock).
  3. On a 360 × 740 viewport the next-service block is **fully visible without scrolling past one screen** below the hero (visual test).
  4. Lighthouse mobile: Performance ≥ 90, Accessibility ≥ 95, SEO ≥ 95 on all 3 demo tenants.
- **Verification:** E2E + Lighthouse CI.

### D-11 Service schedule page & print view
- **Traces:** FR-002, FR-003 · SDD §7.2 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. Week view with previous/next week, date picker, location filter; URL reflects state (`?datum=`, `?hely=`) and is shareable.
  2. Exceptions show *Elmarad / Változás / Rendkívüli* badges; service type and language badges shown.
  3. Regular schedule table per location & period with validity text.
  4. Print stylesheet fits one week for a 3-location tenant on **one A4 page** (PDF print test).
  5. Fully usable without JavaScript (filters degrade to links).
- **Verification:** E2E, print-to-PDF snapshot, JS-disabled test.

### D-12 Locations & contact page
- **Traces:** FR-003, FR-008, L-05 · SDD §7.5 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. Location pages with address, map (click-to-load OSM facade), route-planning deep link, opening hours and accessibility info.
  2. Office hours table with today highlighted and *Most nyitva/Most zárva* computed in Europe/Budapest; exceptions (date ranges) override regular hours.
  3. Contact form with honeypot + rate limit sends email to configured address within **≤ 60 s** (Mailpit test).
  4. No third-party request is made before the visitor clicks the map facade (network log test).
- **Verification:** E2E incl. network assertions.

### D-13 News
- **Traces:** FR-004, FR-023 · SDD §7.5 · **Priority:** P0 · **Est.:** 3 pd
- **AC:**
  1. List (paginated, 12/page) and detail pages; scheduled and expired posts are hidden accordingly.
  2. Open Graph + `NewsArticle` structured data validate (schema validator in CI).
  3. Share links for Facebook, Messenger and copy-link work without loading any third-party script.
- **Verification:** E2E + structured-data test.

### D-14 Weekly announcements
- **Traces:** FR-005 · SDD §7.3 · **Priority:** P0 · **Est.:** 3 pd
- **AC:**
  1. Latest announcement reachable from home and main nav in **1 click**.
  2. Week heading includes the liturgical Sunday name for the tenant's preset (tested for Catholic and Reformed on 10 reference dates).
  3. PDF attachment downloadable and its extracted text searchable (after D-43).
  4. Archive navigation by week; print view.
- **Verification:** E2E; unit tests for heading generation.

### D-15 Events (list, calendar, recurrence, iCal)
- **Traces:** FR-006 · SDD §10 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Single, all-day and recurring (RRULE) events with exdates and single-occurrence overrides.
  2. Hungarian human-readable recurrence text for **≥ 15 rule patterns** (weekly multi-day, nth weekday of month, last weekday of month, yearly…) matches expected strings.
  3. Month view and list view; `/esemenyek.ics` and per-event `.ics` import successfully into Google Calendar, Apple Calendar and Outlook (manual check recorded).
  4. `Event` structured data valid.
- **Verification:** unit + E2E + manual calendar import.

### D-16 Static pages, staff & rite information pages
- **Traces:** FR-007, FR-009, FR-010, L-04 · SDD §7.4–7.5 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Block renderer supports heading, text, image, gallery, quote, embed (allow-listed), CTA, file download.
  2. Staff page groups people (clergy/staff/council), Hungarian name order, obfuscated emails, `tel:` links.
  3. Rite pages generated from the preset (Catholic: 6 rites; Reformed: 4; Baptist: 4) with editable content and a link to the request form (form itself in D-28).
- **Verification:** E2E per demo tenant.

### D-17 Support page, footer, SEO basics
- **Traces:** FR-015, FR-023, FR-109, NFR-08, L-06 · SDD §7.5, §15 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. Support page shows formatted account number with copy button, payment reference, 1% section; instant-payment QR code scans correctly in **2 Hungarian banking apps** (manual test recorded).
  2. Footer shows contact, office hours summary, legal links, social icons.
  3. Per-tenant `sitemap.xml`, `robots.txt`, canonical URLs, `<html lang="hu">`, `Church` structured data; Google Rich Results test passes for home and an event.
- **Verification:** E2E + manual QR and rich-results checks.

---

## 7. M2 — Admin & customization

### D-18 Admin shell, navigation & dashboard
- **Traces:** FR-301, FR-302 · SDD §11.1–11.2 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Admin IA as in SDD §11.1; base font 17 px; touch targets ≥ 44 px (automated check).
  2. Dashboard quick actions open the respective flows in **1 click**.
  3. Warnings implemented: no announcement for the coming Sunday (from Thursday), feast/holiday in next 14 days without exceptions, unfinished onboarding, new requests.
  4. Admin core screens pass axe-core 0 serious/critical.
- **Verification:** E2E + axe.

### D-19 Rich text editor & media library
- **Traces:** FR-303, FR-306, C-06 · SDD §3, §13 · **Priority:** P0 · **Est.:** 6 pd
- **AC:**
  1. Tiptap editor with headings, lists, links, images, allow-listed embeds; paste from Word/Google Docs produces clean output (5 reference documents tested).
  2. Image upload creates AVIF/WebP/JPEG variants at 4 widths, strips EXIF/GPS (verified), prompts for alt text and people-consent flag.
  3. Uploading a 12 MP photo completes processing in **≤ 10 s**; storage quota shown.
  4. Rendering uses allow-list renderer — XSS test corpus (≥ 30 payloads) produces no script execution.
- **Verification:** unit + E2E + security test corpus.

### D-20 Publishing workflow (draft, preview, schedule)
- **Traces:** FR-304 · SDD §4.3, §11.2 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. Draft / publish / schedule (date-time) for pages, news, events, announcements.
  2. Preview renders the real public template in draft mode, unavailable to anonymous visitors.
  3. After publish, the public page reflects the change in **≤ 60 s** including CDN (staging measurement over 20 publishes, p95).
- **Verification:** E2E + timing measurement.

### D-21 Content CRUD: news, announcements, events, pages, staff, locations
- **Traces:** FR-004 … FR-010 (admin side) · **Priority:** P0 · **Est.:** 8 pd
- **AC:**
  1. Create/edit/delete (with confirmation) for each type; auto-generated *Webcím* (slug) with uniqueness handling.
  2. **Weekly announcement flow completes in 3 steps**, defaulting to the coming Sunday.
  3. Drag-and-drop ordering for staff and locations.
  4. Editor E2E suite covers each type end-to-end (create → publish → visible on site → delete).
  5. Events (owner decision 2026-12-06): the website events of this deliverable are edited in the merged Események section at `/munkater/esemenyek` (visibility control, website fields for *Nyilvános*, preview at `…/<id>/elonezet`); the old `/admin/esemenyek…` URLs redirect permanently (E2E).
- **Verification:** E2E.

### D-22 Schedule editor with preview & exceptions
- **Traces:** FR-311, FR-002 · SDD §9, §11.2 · **Priority:** P0 · **Est.:** 7 pd
- **AC:**
  1. Weekly grid editor per location and period; add seasonal periods with validity dates and priority.
  2. Before saving, a preview of the resulting services for the next **8 weeks** is shown, with changes highlighted.
  3. Exception flow: pick date → choose affected services from engine output → cancel/change/add → note → save; result appears on the public schedule.
  4. Office role can perform all schedule tasks; editor role cannot (policy tests).
- **Verification:** E2E + policy tests.

### D-23 Denomination presets & terminology overrides
- **Traces:** FR-101, FR-102, §5 of PRD · SDD §5.1–5.3 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. 7 presets defined (rk, gk, ref, ev, bapt, unit, general) with the terminology table from PRD §5.2, rites, service types, default modules and home layout.
  2. Changing a term updates nav, headings, page titles, admin labels and URL slug; the old URL returns **301** to the new one.
  3. Changing denomination shows a diff preview (terms, modules, rites) before applying.
  4. The Roman Catholic, Reformed, Lutheran and Baptist/free-church presets are reviewed and signed off by the **clergy of the pilot churches** of that denomination (record in `docs/presets-review.md`) — required for R1 GA (M4). Presets without a reviewer (Greek Catholic, Unitarian, general) are labelled *béta* in the setup wizard.
- **Verification:** unit + E2E; review records.

### D-24 Appearance: branding, themes, home composer, navigation, footer
- **Traces:** FR-103 … FR-107, FR-109 · SDD §5.4 · **Priority:** P0 · **Est.:** 7 pd
- **AC:**
  1. Two more themes delivered (*Letisztult*, *Közösségi*) → **3 themes** total, each passing visual, axe and Lighthouse gates.
  2. Color picker blocks saving any color combination below **4.5:1** contrast and suggests the nearest passing shade.
  3. Home composer: add/remove/reorder ≥ 10 section types with per-section settings; live preview.
  4. Navigation editor: rename, reorder, nest (max 2 levels), external links.
- **Verification:** E2E + visual + automated contrast tests.

### D-25 Module toggles & module registry
- **Traces:** FR-105 · SDD §5.5 · **Priority:** P0 · **Est.:** 3 pd
- **AC:**
  1. Toggling a module off removes its nav items, home sections, sitemap entries and admin menu, and its routes return 404; toggling on restores them with content intact.
  2. Test matrix covers all P0/P1 modules on/off.
- **Verification:** E2E matrix.

### D-26 User management & roles
- **Traces:** FR-307, FR-308 · SDD §11.3 · **Priority:** P0 · **Est.:** 3 pd
- **AC:**
  1. Invite by email (Hungarian invitation), change role, deactivate; group-scoped assignment for *Csoportvezető*.
  2. System prevents removing/demoting the last owner (test).
  3. Role changes are audit-logged (after D-40; until then logged to application log).
- **Verification:** E2E + unit.

### D-27 Domains: neutral default address, custom domains, app domain
- **Traces:** FR-108 · SDD §4.1, §13 · **Priority:** P0 · **Est.:** 2 pd
- **AC:**
  1. Every tenant is reachable at `<slug>.<PUBLIC_BASE_DOMAIN>` (configurable value) with HTTPS; no product branding on public pages except the free-tier footer credit (D-87).
  2. On the paid plan, admin adds a custom domain, gets Hungarian DNS instructions, verification runs automatically; certificate issued within **≤ 5 minutes** after DNS propagates. On the free plan the option is shown as an upgrade.
  3. Unverified domains are refused by the TLS ask-endpoint (test).
  4. Non-primary domains and `www.` redirect 301 to the primary domain; the app domain's `/` redirects to the public domain.
  5. Preview from the admin to the public domain works via signed short-lived token (expired/tampered token → 404).
- **Verification:** staging test with a real test domain.

---

## 8. M3 — Pastoral requests, compliance & commercial

### D-28 Request forms (form definitions)
- **Traces:** FR-201, FR-205 · SDD §7.4, §12 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Preset form definitions for every rite of every preset; admins can add/remove/require fields (text, date, select, checkbox, textarea, file ≤ 10 MB).
  2. Multi-step form with summary step; formal *Ön* address; works on 360 px viewport and without JS (single-page fallback).
  3. Spam protection: honeypot + rate limit (≤ 5 submissions/hour/IP-hash/tenant) + time-trap; no third-party captcha.
  4. Submission returns a human reference number (e.g. `KER-2026-0042`).
- **Verification:** E2E + rate-limit test.

### D-29 Requests inbox & notifications
- **Traces:** FR-202, FR-203, FR-206 · SDD §12 · **Priority:** P0 (PDF export P1) · **Est.:** 5 pd
- **AC:**
  1. Inbox with filters (status, form type, date), assignee, internal notes, status transitions *Új → Folyamatban → Lezárt*.
  2. Office notification email contains **no submitted personal data** — only form type, reference and link (asserted in test on email body).
  3. Requester confirmation email sent within **≤ 60 s** with tenant-configurable text.
  4. Single-request PDF export (P1) renders all fields in Hungarian.
- **Verification:** E2E with Mailpit assertions.

### D-30 Encryption & retention of special-category data
- **Traces:** C-03, FR-204 · SDD §8.3 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. Request data and notes stored encrypted (AES-256-GCM, per-tenant data key); a raw DB dump contains **no plaintext** of a seeded marker string (automated test).
  2. Retention: closed requests are deleted after the configured period (default 365 days); daily purge job tested with mocked clock; purge counts audit-logged.
  3. Key rotation runbook executed successfully on staging.
- **Verification:** integration tests; runbook drill record.

### D-31 Legal page generators (Impresszum, privacy notice, accessibility statement)
- **Traces:** C-01, C-02, C-05, C-07 · SDD §14 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. Structured legal-data form; pages generated at `/impresszum`, `/adatkezeles`, `/akadalymentesseg`; linked from every footer.
  2. Privacy notice template reviewed by a Hungarian data-protection lawyer (review record); processor list auto-injected by platform.
  3. Consent records store the hash of the privacy-notice version shown.
  4. Site cannot be switched live (*Oldal élesítése*) until required legal fields are complete.
- **Verification:** E2E + legal review record.

### D-32 Cookie-less default & consent for embeds
- **Traces:** C-04, NFR-06 · SDD §14 · **Priority:** P0 · **Est.:** 3 pd
- **AC:**
  1. Public pages set **0 cookies** and make **0 third-party requests** on load (automated network/cookie assertion on all public routes of demo tenants).
  2. YouTube/Facebook/map embeds render as click-to-load facades with Hungarian notice; choice remembered per provider.
  3. Consent banner appears only when the tenant enables a non-essential integration.
- **Verification:** Playwright network/cookie tests.

### D-33 Security hardening pass
- **Traces:** NFR-05 · SDD §13 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. CSP with nonces, HSTS, Referrer-Policy, Permissions-Policy on all responses; securityheaders-style scan grade **A** or better.
  2. OWASP ASVS L2 checklist completed with no open "fail" items (exceptions documented with owner and date).
  3. Upload validation (MIME sniffing, size limits) and separate media host in place.
  4. External penetration test scheduled/completed in M4 (D-37).
- **Verification:** scan reports; checklist.

### D-87 Plans, entitlements & free tier
- **Traces:** FR-405 · SDD §19.1 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. Plans *Ingyenes*, *Teljes* and workspace tiers defined as data; a single `entitlements(tenant)` function is the only feature check (lint/test rule: no direct plan-key checks elsewhere).
  2. Free tier limits enforced: neutral address only, core modules, 1 GB storage, 3 editors, footer credit — one test per limit, with Hungarian warning at 90 % and block at 100 %.
  3. Downgrade test: a paid tenant with all modules, custom domain and 5 GB media moves to *Ingyenes* → **0 content rows deleted**, paid modules hidden, custom domain redirects, uploads blocked.
  4. Upgrade takes effect within ≤ 60 s of payment confirmation.
- **Verification:** unit + integration tests.

### D-88 Billing: Barion payments & online invoicing
- **Traces:** FR-408, C-13 · SDD §19.2 · **Priority:** P0 · **Est.:** 6 pd
- **AC:**
  1. Monthly/yearly subscription by card via Barion (sandbox E2E: first payment, recurring token charge, failed charge) and by bank transfer against a pro-forma.
  2. Paid → invoice issued through the invoicing service's test environment with correct buyer data, HUF amounts and VAT; invoice PDF emailed and listed in the admin.
  3. Barion callbacks are idempotent: replaying the same callback 10× produces 1 payment and 1 invoice (test).
  4. Dunning: reminders at due, +7, +14 days; downgrade after 30-day grace (mocked clock).
  5. No card data stored anywhere in Churchy (code review + DB schema check).
- **Verification:** sandbox E2E + integration tests.

### D-89 Diocesan organizations & bulk deals
- **Traces:** FR-407 · SDD §19.3 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Organizations, deals and organization billing accounts; subscriptions for many parishes billed to one account on one invoice (sandbox test with 20 parishes).
  2. Bulk provisioning from CSV: 50 parishes created with presets and owner invitations in **≤ 5 minutes**, with a Hungarian validation report (duplicates, slug clashes, bad emails).
  3. Onboarding overview shows per-parish status; an organization user can open **no parish content** (policy + RLS tests).
  4. Deal end → parishes fall back to *Ingyenes* with 30 days' notice; no content deleted.
- **Verification:** integration + E2E.

---

## 9. M4 — Hardening & pilot (GA)

### D-34 Onboarding wizard & checklist
- **Traces:** FR-401, FR-402, G1 · SDD §19 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Platform wizard creates a tenant with preset config + sample content in **≤ 5 minutes** (timed).
  2. Owner checklist with 9 steps and progress; sample content removable in 1 click; *„Hamarosan”* banner until go-live.
  3. In a timed trial, **3 of 3** test churches reach go-live in **≤ 2 hours** of active work without developer help.
- **Verification:** timed trials (recorded).
- **Site builder (operators only, ADR-21):** the real URL -> draft site agent behind the landing teaser: crawl, extract, plan with Claude, review, apply. Runbook `docs/runbooks/site-builder.md`. Not part of AC 1-3 (those stay on the mock importer in demo); security-review label.

### D-35 Performance gate
- **Traces:** NFR-01, G6 · SDD §15 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. Lighthouse CI (mobile) on home, schedule, news detail, event detail for all 3 demo tenants × 3 themes: Performance **≥ 90**, enforced as a CI gate.
  2. Lab LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms on "Moto G / 4G" profile.
  3. Home first-load transfer **≤ 1 MB**; public JS **≤ 70 KB** gzipped.
- **Verification:** Lighthouse CI + bundle analyzer report.

### D-36 Accessibility gate
- **Traces:** NFR-04 · SDD §16 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. axe-core 0 serious/critical across all public routes and admin core screens; Lighthouse Accessibility **≥ 95**.
  2. Manual audit with NVDA (Windows) and VoiceOver (iOS) on 8 key journeys — no blocking issues open.
  3. Font-size control (A/A+/A++), 200 % zoom without loss of content, `prefers-reduced-motion` respected.
- **Verification:** automated reports + manual audit report.

### D-37 Load test & penetration test
- **Traces:** NFR-03, NFR-05 · SDD §17 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. k6 "Sunday morning" scenario with 1,000 tenants seeded: **200 req/s** sustained 15 min, p95 < 500 ms on cache misses, error rate < 0.1 %.
  2. External penetration test: **0 open critical/high** findings at GA.
- **Verification:** k6 report; pentest report.

### D-38 Usability validation
- **Traces:** NFR-10, G2, G3 · SDD §17 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. 5 editors aged 55+: **≥ 4/5** upload weekly announcements unassisted in ≤ 3 min; **≥ 4/5** add a schedule exception unassisted in ≤ 5 min.
  2. 5 visitors: **≥ 90 %** find the next service time in ≤ 10 s on a phone.
  3. All severity-1 usability issues fixed before GA.
  4. **Round 1 runs on the prototype** in W4–W5 (all personas incl. workspace); its severity-1 findings are fixed in the UI before the affected module's BE slice starts. Round 2 in W9 is a short confirmation on the real system.
- **Verification:** moderated usability study reports (round 1 and 2).

### D-39 Backups, restore & runbooks
- **Traces:** NFR-02, NFR-07 · SDD §18 · **Priority:** P0 · **Est.:** 3 pd
- **AC:**
  1. Production PITR + daily logical backups to separate EU storage with 30-day retention.
  2. Full restore drill on production-like data completes within **≤ 4 h** (RTO) with ≤ 24 h data loss (RPO).
  3. Runbooks published: restore, key rotation, domain troubleshooting, tenant export/delete, incident response (72-h GDPR notification).
- **Verification:** drill record; runbooks in `docs/runbooks/`.

### D-40 Audit log
- **Traces:** FR-310 · SDD §8.2 · **Priority:** P1 · **Est.:** 2 pd
- **AC:**
  1. Logs publish, delete, settings, permission, domain, request-status and purge events with actor and timestamp; IPs stored only as salted hash.
  2. Viewable by owner/admin with filters; retained 2 years.
- **Verification:** E2E.

### D-41 Pilot with 5 churches & GA readiness
- **Traces:** PRD §10 success metrics · **Priority:** P0 · **Est.:** 2 pd (+ support time)
- **AC:**
  1. **5 pilot churches** covering at least **Roman Catholic, Reformed, Lutheran and one free church**, at least 2 of them onboarded through the pilot diocese's bulk deal, live on production for **≥ 4 weeks**; ≥ 2 pilots on the paid plan with real (or 100 % discounted) invoices issued.
  2. During the pilot: uptime ≥ 99.9 %, 0 data-exposure incidents, ≥ 4 of 5 churches update announcements/schedule weekly, editor CSAT ≥ 4.3/5.
  3. Preset sign-offs by pilot clergy (D-23 AC4) and legal review (D-31 AC2, terms of service) complete.
  4. GA go/no-go meeting held with documented decision.
- **Verification:** pilot report with metrics.

---

## 10. M5 — Workspace foundation (R2)

### D-51 Unified people & teams model, directory
- **Traces:** FR-502, FR-503, FR-009, G10 · SDD §21.1 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Workspace features built on the shared `people` table from D-02 (login link, public flag, contact visibility, skills); the public staff page (D-16) keeps working (R1 E2E suite green).
  2. Teams, positions and memberships manageable in the workspace; a person can belong to multiple teams with multiple positions.
  3. Directory search & filter by team/position/skill in Hungarian collation order; each contact field obeys the person's visibility setting (tested for 4 visibility levels).
  4. Seed data: each demo tenant has ≥ 6 employees, ≥ 30 volunteers (incl. 3 without login, 2 minors), ≥ 5 teams.
- **Verification:** E2E + unit tests.

### D-52 Workspace roles & policy extension
- **Traces:** FR-504 · SDD §21.2 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. 8 workspace roles with team/room/category scopes implemented in `can()`.
  2. Unit test for **every cell** of the SDD §21.2 matrix, including scope boundaries (other team, other room, other HR category).
  3. Website and workspace roles combine additively (tests for 5 representative combinations).
- **Verification:** unit tests.

### D-53 Munkatér shell & „Ma” home
- **Traces:** FR-501, FR-506, NFR-13 · SDD §20 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. `/munkater` with bottom bar (mobile) / sidebar (desktop); hidden items for disabled modules or missing permissions.
  2. *Ma* shows to-dos (pending assignments, reviews, approvals), today, this week, my requests — each block appears only when non-empty.
  3. Workspace pages are `private, no-store` and `noindex` (header test).
  4. *Ma* interactive **≤ 1 s** p75 on mid-range phone profile; axe 0 serious/critical.
  5. Workspace **plan tiers** (`none / 50 / 150 / 300` users): modules enabled per tier; warning at 90 % of the user cap, new invitations blocked at 100 %; deactivated users not counted (tests per tier).
- **Verification:** E2E + Lighthouse (authenticated) + header tests.

### D-54 Notification service (in-app, email, web push)
- **Traces:** FR-505, NFR-16 · SDD §26.1 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Notification center with unread count; per-kind channel preferences; daily digest option; quiet hours 22:00–07:00 hold non-urgent pushes.
  2. Web push delivered on Android Chrome, desktop Chrome/Firefox/Edge and installed iOS PWA (manual matrix recorded).
  3. Fan-out to a 40-person team completes in **≤ 2 min**; batching collapses ≥ 5 plan edits within 10 min into **1** notification.
  4. No notification payload or email contains HR/pastoral content (automated assertion on all templates).
- **Verification:** integration tests + device matrix.

### D-55 Installable PWA
- **Traces:** FR-506 · SDD §26.2 · **Priority:** P0 · **Est.:** 3 pd
- **AC:**
  1. Per-tenant manifest (name, icons from logo, theme colour) — Lighthouse PWA installability checks pass.
  2. App shell and *Ma* / *Naptár* open offline with last cached data and an *„Offline vagy”* banner.
  3. Hungarian iOS install guide shown on iOS Safari when not installed.
- **Verification:** Lighthouse + Playwright offline emulation.

### D-56 Volunteer invitations & account lifecycle
- **Traces:** FR-509, FR-510 · **Priority:** P1 · **Est.:** 3 pd
- **AC:**
  1. CSV import (name, email, phone, teams) with validation report; 200 rows imported in ≤ 30 s.
  2. Team invite link with leader approval; people without login manageable by their leader.
  3. Deactivation removes access within 1 minute (sessions revoked), keeps history, and removes the person from future suggestions.
  4. First workspace login shows the employee/volunteer privacy notice with stored acknowledgement (C-09).
- **Verification:** E2E.

---

## 11. M6 — Calendars & rooms (R2)

### D-57 Unified events with calendars & visibility
- **Traces:** FR-601, FR-602, FR-609 · SDD §22.1 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Internal event creation/editing on the shared `events` table (D-02); public events created by the website stream (D-15) remain correct (R1 E2E suite green).
  2. Shared, team, personal and absence calendars; editor permissions per calendar.
  3. **Negative tests**: events with visibility `private`, `team`, `staff` never appear on any public route, iCal feed, sitemap or search (all 4 surfaces tested).
  4. Changing visibility to `public` makes the event appear on the website within ≤ 60 s.
  5. One Események section for public and internal events (owner decision 2026-12-06): one list with a visibility filter and badge, one form with a visibility control; *Nyilvános* is offered and accepted only with the website permission (`event.create` / `event.edit`), checked by the server actions (policy and action tests).
- **Verification:** integration + E2E.

### D-58 Calendar views & computed layers
- **Traces:** FR-601, FR-603, FR-608, NFR-13 · SDD §22.1 · **Priority:** P0 · **Est.:** 6 pd
- **AC:**
  1. Day/week/month/agenda views (agenda default < 768 px) with Hungarian locale, Monday week start.
  2. Layers toggleable: events, services, bookings, my assignments, absences; services shown with plan status and team.
  3. Absences show *Távol* only; type/reason visible only to HR handlers (policy test).
  4. Month view with 500 entries renders **≤ 500 ms**.
- **Verification:** E2E + performance test.

### D-59 Invitations, RSVP, reminders, personal iCal feed
- **Traces:** FR-604, FR-606, FR-607 · SDD §22.2 · **Priority:** P0 (feed) / P1 (RSVP, reminders) · **Est.:** 4 pd
- **AC:**
  1. Invite people/teams; RSVP from app and from email; organiser sees response counts.
  2. Reminders delivered within ±1 min of the configured offset (mocked clock test); rescheduled on event change.
  3. Personal feed imports into Google, Apple and Outlook calendars; regenerated token invalidates the old URL immediately; feed contains only events the user may see.
- **Verification:** integration + manual calendar import record.

### D-60 Rooms catalog & conflict-free booking
- **Traces:** FR-701 … FR-704, FR-710, NFR-15, G8 · SDD §23.1–23.2 · **Priority:** P0 · **Est.:** 7 pd
- **AC:**
  1. Rooms and resources with capacity, features, photos, managers, approval policy.
  2. Exclusion constraint in place; **100 parallel conflicting requests → exactly 1 succeeds** (integration test).
  3. On conflict, ≥ 1 alternative (room or time) offered when one exists (10 scripted scenarios).
  4. Approval flow with tentative holds that expire after `holdHours` (mocked clock test).
  5. Booking a free room from the phone takes **≤ 1 minute** for ≥ 4/5 test users.
- **Verification:** integration + usability test.

### D-61 Recurring bookings, rules, service auto-block, event-linked booking
- **Traces:** FR-605, FR-705 … FR-707 · SDD §23.3–23.4 · **Priority:** P0 (P1 rules) · **Est.:** 6 pd
- **AC:**
  1. Weekly series expanded 12 months ahead; creation reports conflicts per occurrence (*„52 alkalomból 3 ütközik”*); "this / this and following / all" edits work.
  2. Rules enforced: bookable hours, minimum notice, max duration, horizon, blackout periods (one test per rule).
  3. Services block mapped rooms with buffers; schedule changes update blocks within ≤ 5 min; clashes recorded and room manager notified — nothing auto-cancelled.
  4. Room can be booked from the event form in the same save.
- **Verification:** integration + E2E.

### D-62 Facility daily list & usage reports
- **Traces:** FR-708, FR-711 · SDD §23.5 · **Priority:** P1 · **Est.:** 2 pd
- **AC:**
  1. Daily list emailed at 06:30 Europe/Budapest with all of today's bookings and setup notes.
  2. CSV usage report per room/team/month opens correctly in Hungarian Excel (UTF-8 BOM, `;`), totals match DB aggregates.
- **Verification:** integration tests.

---

## 12. M7 — Worship & rotas (R2)

### D-63 Service occurrence materialization
- **Traces:** FR-801, FR-603 · SDD §24.1 · **Priority:** P0 · **Est.:** 3 pd
- **AC:**
  1. Occurrences created lazily and by nightly job for 8 weeks; unique key prevents duplicates (concurrency test).
  2. Cancelling or moving a service via schedule exception updates occurrence status and notifies plan owner + team within ≤ 5 min; *Áthelyezés* moves plan and assignments in one action.
- **Verification:** integration tests.
- **Progress (jobs + server, no tests yet):** jobs `occurrences-materialize` (nightly) and `occurrences-sync` (every 5 min) in `apps/web/server/jobs/workspace/occurrences.ts`; `ServicePlanRepo.moveToOccurrence` (both adapters) behind the *Áthelyezés* action on `/munkater/liturgia/[id]`. **Left:** the concurrency test of AC1, integration tests, switching the schedule/plans modules to the DB adapter.

### D-64 Song library, hymnals & arrangements
- **Traces:** FR-803, FR-804, L-11 · SDD §24.2, §24.6 · **Priority:** P0 (P1 arrangements) · **Est.:** 7 pd
- **AC:**
  1. Songs with all PRD FR-803 fields; hymnal refs (platform catalog + church-defined songbooks); search by title, first line, hymnal number (*„RÉ 42”*), theme, season — accent-insensitive.
  2. Arrangements with ChordPro; transposition to all 12 keys correct for a 20-song reference set; capo display; H/B naming per user setting (*B♭* ↔ *B*, *B* ↔ *H* tested).
  3. Import from CSV (title, hymnal, number, first line, key, tempo, themes) for ≥ 500 songs in ≤ 60 s, with a Hungarian validation report (row-level errors, duplicates).
  4. The platform ships **only the hymnal name catalog** — a new tenant has 0 songs (test); a downloadable CSV template is provided.
- **Progress, CSV import (AC3/AC4, no tests yet):** `/munkater/enektar/import` (upload → preview with row-level Hungarian report and skip/update/create decisions for duplicates → confirm → summary) and the template at `/munkater/enektar/import/sablon` (Hungarian headers, UTF-8 BOM, `;`, one fictitious row). Pure parser in `apps/web/lib/worship/song-import/` (UTF-8 with/without BOM, Windows-1250 fallback, `;` `,` tab, quoted fields; duplicates by accent-folded title and hymnal number), write path `apps/web/server/song-import.ts` through the contracts `SongRepo` (the music module's models have no hymnal refs, SDD ADR-20; both stacks share the same tables in the DB adapter). `SongRepo` has no bulk or transactional write, so the import is validated up front and reported per row, not all-or-nothing. First line, key and tempo become the default arrangement's ChordPro. **Left:** unit and E2E tests, the 500-song / 60 s measurement against the DB adapter, a bulk repository method if all-or-nothing is wanted. In demo mode the mock `SongRepo` and the in-process music DB are separate stores, so imported songs appear in the plan editor but not in the Énektár list until the `db` adapter is on.
- **Verification:** unit + E2E.

### D-65 Attachments: upload, versioning, preview, access control
- **Traces:** FR-805, C-10 · SDD §24.5 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Upload PDF/audio/MusicXML/image/link to song, arrangement, plan or item; rights-confirmation checkbox required.
  2. New version supersedes old; history viewable; plan shows newest.
  3. Inline preview: PDF (pdf.js), audio streaming with seek (range requests), ChordPro, images.
  4. Access: unauthorized users and anonymous requests get 403/404; signed URLs expire after 5 min; attachments never appear in sitemaps/search/public pages (negative tests).
  5. Takedown by hash disables the file across the tenant.
- **Verification:** integration + E2E + security tests.

### D-66 Service plans, templates & item editor
- **Traces:** FR-801, FR-802 · SDD §24.2–24.3 · **Priority:** P0 · **Est.:** 6 pd
- **AC:**
  1. Templates for every preset's main service types (≥ 2 per preset family); new plan from template in 1 action.
  2. Item editor: add/reorder (drag & keyboard), song picker with last-used info, key override, duration totals (*„Összesen: 58 perc”*), responsible person.
  3. A typical 12-item plan can be built from template in **≤ 5 minutes** by ≥ 2/3 worship leaders in usability test.
- **Verification:** E2E + usability test.

### D-67 Team scheduling, one-tap responses, swaps & generic rotas
- **Traces:** FR-806, FR-812, G7 · SDD §24.4 · **Priority:** P0 (P1 generic rota) · **Est.:** 7 pd
- **AC:**
  1. Candidate ranking applies hard filters (absence, availability, overlapping assignment) — **0 suggestions violating a hard filter** across a 200-case generated test set; reasons shown.
  2. Bulk-assign a month; accept/decline via signed one-tap email link without login (token single-purpose, 14-day expiry, tamper test).
  3. Swap requests: first eligible acceptance wins (concurrency test); leader notified.
  4. Reminders 3 days and 1 day before; generic rota for ≥ 3 non-music teams on demo tenants.
- **Verification:** unit + integration + E2E.
- **Progress, generic rota (UI/mock part, module `ws.rota`):** screen `/munkater/beosztas` (month × positions per non-music team, SDD §24.4), assign through the ranking, *Hónap kitöltése* (AC2, bulk part), swap and answer (AC3 UI), *Szolgálataim* and to-dos on *Ma*; AC4 generic rota: ≥ 3 non-music teams per demo church (`seed/build-rota.ts`, tested). Policy `rota.view` / `rota.swap`. **Left to the BE part:** DB adapter (`assignments` with `plan_id` null and the `rota.swap` team scope under RLS), AC1 generated 200-case set against the DB, signed one-tap links, the swap concurrency (row lock) test, the 3-day and 1-day reminders.

### D-68 Review & approval workflow, comments, change notifications
- **Traces:** FR-807 · SDD §24.3 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. State machine per SDD §24.3: every allowed transition works, every forbidden transition rejected (table-driven tests).
  2. Comments on plan/items with @mentions notifying the mentioned person; resolve/unresolve.
  3. Post-approval edits produce **one** batched change summary listing added/removed/reordered items and key changes (diff test fixtures).
  4. Auto-lock 6 h after service writes song usages.
- **Verification:** unit + E2E.
- **Progress (jobs + server, no tests yet):** `plan-auto-lock` (hourly) and `plan-change-summary` (every 10 min) in `apps/web/server/jobs/workspace/plan-lock.ts`; table `song_usages` (migration 0042) with `ServicePlanRepo.recordSongUsages` / `listSongUsages`; review, approval, mention and change-summary messages through `notify()` (`apps/web/server/worship/plan-notify.ts`), no longer written by the repositories. **Left:** tests, DB-adapter integration tests.

### D-69 Stage/rehearsal view & offline plans
- **Traces:** FR-808, NFR-14, G7 · SDD §24.7 · **Priority:** P1 · **Est.:** 5 pd
- **AC:**
  1. Full-screen view, swipe/arrow/Bluetooth-pedal navigation, next-item preview, attachment switcher.
  2. From a notification, the plan with attachments is reached in **≤ 2 taps**.
  3. Downloaded plan + attachments (test plan: 8 PDFs, 4 MP3s, ≈ 60 MB) open with network fully offline; storage warning above 200 MB; on reconnect, changes are shown.
- **Verification:** Playwright offline tests + manual tablet test.

### D-70 Plan PDF export & song usage reports
- **Traces:** FR-809, FR-810 · **Priority:** P1 · **Est.:** 3 pd
- **AC:**
  1. Team PDF (items, keys, people, notes) and congregation *énekszám-tábla* PDF, A4, Hungarian formatting.
  2. Usage report per period: count, last used, per song; CSV export opens in Hungarian Excel; numbers match `song_usages`.
- **Verification:** snapshot tests + integration.

---

## 13. M8 — HR, diocesan portal & R2 GA (R2)

### D-71 HR categories, submission & ticket lifecycle
- **Traces:** FR-901 … FR-903, G9 · SDD §25.1–25.2 · **Priority:** P0 · **Est.:** 7 pd
- **AC:**
  1. 8 default categories seeded and configurable (fields, who can submit, handlers, confidentiality, retention).
  2. Lifecycle per SDD §25.2 with reference numbers; threaded messages; internal notes never visible to requester (policy + UI test).
  3. Ticket content, messages and attachments encrypted; DB dump contains no plaintext of a seeded marker (automated test).
  4. Emails contain only reference, category and link (template assertion).
- **Verification:** integration + E2E.

### D-72 Approval chains & SLA tracking
- **Traces:** FR-902, FR-907 · SDD §25.2, §25.5 · **Priority:** P0 (P1 SLA dashboard) · **Est.:** 4 pd
- **AC:**
  1. Chains with manager/person/role steps; self-approval skipped; absent approver auto-delegated to deputy (logged); unresolved step routed to HR — each rule unit-tested.
  2. `due_at` in working hours using the Hungarian working-day calendar; reminders at 75 % and overdue (mocked clock).
  3. HR dashboard: open by category/status, overdue list, median resolution time — figures match DB queries.
- **Verification:** unit + integration.

### D-73 Leave requests, working-day calculation, absences & conflicts
- **Traces:** FR-904, FR-905, FR-608, L-12 · SDD §25.3 · **Priority:** P0 (P1 balances) · **Est.:** 6 pd
- **AC:**
  1. Working days computed per person work pattern, holidays and swapped working days — **≥ 40 test cases** incl. half days, Tue–Sun patterns, year boundary, swapped Saturdays.
  2. `workday_calendar` loaded for current and next year; CI test fails if next year's data is missing after 1 December.
  3. Approval creates absence, calendars show *Távol*, overlapping accepted assignments are listed to team leaders with *Helyettes keresése* within ≤ 5 min.
  4. Balances: entitlement + carry-over + adjustments − used; employee sees own balance only.
- **Verification:** unit + E2E.

### D-74 Confidential tickets & safeguarding
- **Traces:** FR-906, C-11, NFR-17 · SDD §25.4 · **Priority:** P0 · **Est.:** 4 pd
- **AC:**
  1. Confidential categories visible only to scoped handlers + requester; *Vezető*, other HR handlers and platform impersonation get 404 (tests for each).
  2. Every open requires a reason; 100 % of reads present in audit log (test).
  3. Anonymous mode stores no requester identity (DB inspection test) and supports replies via one-time access code.
  4. Handover makes ticket read-only and records recipient and date.
- **Verification:** integration + security review.
- **Status (2026-12-06):**
  - **UI part (mock):** AC1 (404 per role: e2e `hr.spec.ts`, `hr-confidential.spec.ts`; policy cells in `MATRIX.md`), AC2 (reason on every open; the read log is an in-memory demo store, **not** `audit_log`), AC3 (no requester stored in the mock; hashed one-time code; reply through the code) and AC4 (handover read-only) work against the mock adapter. The module `ws.hr.confidential` can be switched off: tickets are unreachable (404), content is kept, access never loosens.
  - **BE part (S6, DB adapter `hr` + `absences`, migration 0037):** encryption at rest (D-30), `access_log` writes for 100 % of reads (`hr.db.test.ts`), the DB inspection test of AC3 (no requester/author, scrypt-hashed code), confidential tickets invisible to the diocese (excluded by RLS) and diocesan isolation tests (`isolation.db.test.ts`) are in. **Still open:** the public rate-limited anonymous lookup endpoint, the diocesan confidential-handler path, ticket e-mails/pushes from the worker. **Do not open to real users before staging sign-off (DoD #10); `security-review` label.**

### D-75 Staff records, documents, onboarding/offboarding
- **Traces:** FR-908, FR-909 · SDD §25.1 · **Priority:** P1 · **Est.:** 5 pd
- **AC:**
  1. Staff profile with employment type, manager, work pattern; restricted documents encrypted, downloads audit-logged.
  2. Checklist templates; instance creation on hire/leave with assignees and due dates; overdue tasks highlighted.
  3. Offboarding completion triggers account deactivation prompt (D-56).
- **Verification:** E2E.

### D-76 Volunteer compliance tracking
- **Traces:** FR-910, C-12 · SDD §25.1 · **Priority:** P1 · **Est.:** 3 pd
- **AC:**
  1. Compliance kinds configurable; required per team (e.g. youth team requires *Erkölcsi bizonyítvány*).
  2. Only verification fact, verifier, date and expiry stored — **no file upload possible** for these items.
  3. Reminders 30 days before expiry; people missing a required item are flagged (not auto-blocked) in scheduling suggestions.
- **Verification:** unit + E2E.

### D-77 Payroll export
- **Traces:** FR-911 · SDD §25.6 · **Priority:** P1 · **Est.:** 2 pd
- **AC:**
  1. Monthly CSV of approved absences per employee; **column mapping configurable** (choose, rename and order columns; save as a named profile); opens correctly in Hungarian Excel.
  2. Export totals equal the sum of approved working days per employee (test).
- **Verification:** integration.

### D-78 R2 quality, privacy & security gate + workspace pilot
- **Traces:** C-08, C-09, NFR-13 … NFR-17, PRD §10 workspace metrics · SDD §28 · **Priority:** P0 · **Est.:** 6 pd (+ pilot support)
- **AC:**
  1. 2FA enforced for privileged workspace roles; HR screens idle timeout 30 min.
  2. Retention defaults and employee/volunteer privacy notices reviewed by a Hungarian employment/data-protection lawyer (record).
  3. External penetration test of the workspace **and diocesan portal**: 0 open critical/high.
  4. axe 0 serious/critical on all workspace routes; NFR-13 performance met.
  5. Usability: ≥ 4/5 volunteers accept an assignment and open the plan attachments unassisted in ≤ 1 min; ≥ 2/3 HR handlers process a leave request end-to-end in ≤ 3 min.
  6. **3 pilot churches** (≥ 2 denominations, ≥ 1 linked to a pilot diocese using the portal) use calendars, rooms, worship planning and HR for **≥ 6 weeks** with 0 double bookings, 0 data-exposure incidents, ≥ 80 % plans approved ≥ 48 h before services.
- **Verification:** reports, review records, pilot report.

### D-84 Diocesan organizations, linking & HR delegation
- **Traces:** FR-912, FR-913 · SDD §4.2, §25.7 · **Priority:** P0 · **Est.:** 5 pd
- **AC:**
  1. Organizations, org memberships, links and delegations implemented; linking requires approval by **both** parish owner and diocesan admin; either side can revoke; all steps audit-logged in both places.
  2. RLS branch exists **only** on HR tables; extended isolation suite: a diocesan session reads **0 rows from 100 % of non-HR tables** and 0 rows from non-delegated categories or unlinked parishes.
  3. Revoking a link removes access on the next request (test) and returns open delegated tickets to the parish HR handler with a notification.
- **Verification:** integration + security tests.

### D-85 Diocesan HR portal (dashboard & cross-parish ticket handling)
- **Traces:** FR-914 · SDD §25.7 · **Priority:** P0 · **Est.:** 6 pd
- **AC:**
  1. Portal at the organization's domain with *Áttekintés, Kérések, Távollétek, Sablonok, Jelentések, Plébániák*; mandatory 2FA for all diocesan users.
  2. Unified inbox across linked parishes with parish filter; ticket handling identical to D-71/D-72/D-74 (shared components, same tests).
  3. Every diocesan read and action appears in the **parish's** audit log with the organization as actor (test).
  4. Explicit context switch between *Egyházmegye* and *Plébánia* for users with both; a session never carries both contexts (test).
  5. Dashboard for 100 linked parishes with 5,000 tickets loads in **≤ 1.5 s** p95.
- **Verification:** E2E + performance test.

### D-86 Diocesan HR templates & cross-parish reports
- **Traces:** FR-915, FR-916 · SDD §25.7 · **Priority:** P1 · **Est.:** 3 pd
- **AC:**
  1. Versioned category templates pushed to linked parishes; template-owned fields read-only in the parish; template update propagates to all linked parishes within ≤ 5 min.
  2. Cross-parish leave-balance, absence and SLA reports, and payroll CSV with a *Plébánia* column; totals equal the sum of the per-parish exports (test).
  3. Staff with `employer = diocese` appear in diocesan reports regardless of the parish they serve.
- **Verification:** integration tests.

---

## 14. M9 — Website v1.x enhancements (R1, post-GA)

| ID | Deliverable | Traces | Pri. | Est. | Key measurable acceptance criteria |
|---|---|---|---|---|---|
| D-42 | Groups & ministries | FR-011 | P1 | 4 pd | Group pages with own events; *Csoportvezető* can edit only own group (policy tests pass); groups listed in Hungarian collation order. |
| D-43 | Site search | FR-019, L-09 | P1 | 4 pd | Search over 5 content types; accent-insensitive and stemmed (≥ 20 Hungarian query test cases pass, e.g. `ujev`→*újév*, `keresztelő`→*keresztelési*); p95 < 300 ms. |
| D-44 | Sermons & podcast feed | FR-012 | P1 | 4 pd | Audio upload or external URL; podcast RSS validates in a podcast validator and imports in Apple Podcasts & Spotify; transcript field. |
| D-45 | Livestream module | FR-013 | P1 | 2 pd | *ÉLŐ* badge shown during services flagged `livestream` (±15 min window, mocked-clock tests); click-to-load embed. |
| D-46 | Gallery & documents | FR-014, FR-022 | P1 | 4 pd | Albums with lightbox (keyboard + swipe accessible); document folders; images lazy-loaded, gallery page Lighthouse Perf ≥ 90. |
| D-47 | Liturgical calendar widget & holiday templates | FR-018, FR-312 | P1 | 5 pd | Today's liturgical day correct for 50 reference dates per preset family; holiday templates (*Nagyhét, Karácsony, Szilveszter/Újév, Mindenszentek*) generate editable exceptions with preview. |
| D-48 | 2FA, version history, mobile admin, platform console, export | FR-305, FR-309, FR-313, FR-403, FR-404 | P1 | 12 pd | TOTP mandatory for owner/admin; restore any of last 50 versions; core editor tasks pass E2E on 390 px viewport; full tenant export ZIP re-importable into an empty tenant with 100 % content parity. |
| D-49 | Newsletter, funeral notices, mass intentions | FR-020, FR-021, FR-017 | P2 | 6 pd | Double opt-in with 1-click unsubscribe; digest sent to 1,000 test subscribers in ≤ 10 min; funeral notices auto-expire; mass intentions attached to resolved services. |
| D-50 | Online giving (Barion) & import | FR-016, FR-406 | P2 | 4 pd | Each church connects its own Barion account; sandbox one-off & recurring donations end-to-end with purpose selection; WordPress WXR import of posts/pages with ≥ 95 % items imported. |

---

## 15. M10 — Workspace v1.x enhancements (R2, post-GA)

| ID | Deliverable | Traces | Pri. | Est. | Key measurable acceptance criteria |
|---|---|---|---|---|---|
| D-79 | Internal documents library | FR-507 | P1 | 3 pd | Folders with team/role access; unauthorized access returns 404 (policy tests); full-text search over PDF text. **Status (2026-12-06):** UI part (mock) built at `/munkater/dokumentumok` with policy actions `docs.open`/`docs.manage`/`docs.folder.read` (every cell tested), accent-insensitive search over extracted PDF text, upload with type/size/quota checks and audited downloads; BE part open: `doc_folders`/`doc_files` tables with RLS, Postgres full-text index, private storage with signed URLs, encryption of restricted folders and `audit_log` downloads (D-75 AC1), SDD §20.4. **BE part, partly (2026-12-07):** DB adapter `documents` (`DATA_ADAPTER_DOCUMENTS=db`, migration 0038: `doc_folders`/`doc_files`, RLS tenant isolation, readable `folderIds` applied in SQL, accent-insensitive search); still open: storage/signed URLs, encryption of restricted folders, `audit_log` downloads, actor-aware folder RLS. |
| D-80 | Internal notice board | FR-508 | P2 | 2 pd | Posts targeted to roles/teams; read confirmation report shows % read per post; push on publish. **UI/mock part built** (`/munkater/hirek`, module `ws.board`, policy `board.view` / `board.manage`, repository `board`, push template `board.published`; the three demo churches have seed posts, the Baptist one moved to the L300 tier so the module can be shown). **Left to the BE part:** DB adapter with `board_posts` / `board_receipts` and audience RLS, the real push delivery, the access test that a post is not readable outside its audience. **BE part, partly (2026-12-07):** DB adapter `board` (`DATA_ADAPTER_BOARD=db`, migration 0038: `board_posts`/`board_receipts`, tenant isolation, audience columns); still open: audience RLS (needs the actor in the DB session), real push delivery. |
| D-81 | External room rental requests | FR-709 | P2 | 4 pd | Public form creates pending booking; requester data encrypted; requester notified of decision within ≤ 60 s of approval; spam protection as D-28. |
| D-82 | Public song numbers & lyrics export | FR-811, FR-813 | P2 | 3 pd | Only titles/hymnal numbers published on the service detail (no attachments — negative test); lyrics export only for songs whose licence field allows it. |
| D-83 | Two-way calendar sync | FR-606 (P2 part) | P2 | 8 pd | Google & Microsoft 365 two-way sync for personal calendars; changes propagate ≤ 5 min both ways; no internal-only data leaves without user opt-in. |

---

## 16. Traceability matrix (PRD → deliverables)

| PRD requirement(s) | Deliverable(s) |
|---|---|
| FR-001 | D-10 |
| FR-002, FR-003 | D-09, D-11, D-12, D-22 |
| FR-004 | D-13, D-21 |
| FR-005 | D-14, D-21 |
| FR-006 | D-15, D-21 |
| FR-007, FR-009, FR-010 | D-16, D-21 |
| FR-008 | D-12 |
| FR-011 | D-42 |
| FR-012 | D-44 |
| FR-013 | D-45 |
| FR-014, FR-022 | D-46 |
| FR-015, FR-023, FR-109 | D-13, D-17 |
| FR-016, FR-406 | D-50 |
| NFR-11, G4 (delivery approach) | D-90, D-91, D-92 |
| FR-405 | D-87 |
| FR-407 | D-89 |
| FR-408, C-13 | D-88 |
| FR-017, FR-020, FR-021 | D-49 |
| FR-018, FR-312 | D-47 |
| FR-019 | D-43 |
| FR-101, FR-102 | D-23 |
| FR-103 … FR-107 | D-08, D-24, D-25 |
| FR-108 | D-03, D-27 |
| FR-201 … FR-206 | D-28, D-29, D-30 |
| FR-301, FR-302 | D-18 |
| FR-303, FR-306 | D-19 |
| FR-304 | D-20 |
| FR-305, FR-309, FR-313, FR-403, FR-404 | D-48 |
| FR-307, FR-308 | D-04, D-05, D-26 |
| FR-310 | D-40 |
| FR-311 | D-22 |
| FR-401, FR-402 | D-34 |
| L-01 … L-10 | D-06, D-09, D-43, global DoD #2 |
| NFR-01 | D-10, D-35 |
| NFR-02, NFR-07 | D-07, D-39 |
| NFR-03 | D-37 |
| NFR-04 | D-08, D-36, global DoD #3 |
| NFR-05 | D-03, D-04, D-33, D-37 |
| NFR-06, C-04 | D-32 |
| NFR-08 | D-13, D-15, D-17 |
| NFR-10 | D-38 |
| NFR-11 | D-01, global DoD #4 |
| NFR-12 | D-07 |
| C-01, C-02, C-05, C-07 | D-31 |
| C-03 | D-30 |
| C-06 | D-19 |
| **R2 — Workspace** | |
| FR-501, FR-506 | D-53, D-55 |
| FR-502, FR-503 | D-51 |
| FR-504 | D-52 |
| FR-505 | D-54 |
| FR-507, FR-508 | D-79, D-80 |
| FR-509, FR-510 | D-56 |
| FR-601, FR-602, FR-609 | D-57 |
| FR-603, FR-608 | D-58, D-63, D-73 |
| FR-604, FR-606, FR-607 | D-59, D-83 |
| FR-605 | D-61 |
| FR-701 … FR-704, FR-710 | D-60 |
| FR-705 … FR-707 | D-61 |
| FR-708, FR-711 | D-62 |
| FR-709 | D-81 |
| FR-801, FR-802 | D-63, D-66 |
| FR-803, FR-804 | D-64 |
| FR-805 | D-65 |
| FR-806, FR-812 | D-67 |
| FR-807 | D-68 |
| FR-808 | D-69 |
| FR-809, FR-810 | D-70 |
| FR-811, FR-813 | D-82 |
| FR-901 … FR-903 | D-71 |
| FR-904, FR-905 | D-73 |
| FR-906 | D-74 |
| FR-907 | D-72 |
| FR-908, FR-909 | D-75 |
| FR-910 | D-76 |
| FR-911 | D-77 |
| FR-912, FR-913 | D-84 |
| FR-914 | D-85 |
| FR-915, FR-916 | D-86 |
| L-11 | D-64 |
| L-12 | D-72, D-73 |
| NFR-13 | D-53, D-58, D-78 |
| NFR-14 | D-55, D-69 |
| NFR-15 | D-60 |
| NFR-16 | D-54 |
| NFR-17 | D-74, D-78 |
| C-08, C-09 | D-56, D-71, D-78 |
| C-10 | D-65, D-82 |
| C-11 | D-74 |
| C-12 | D-76 |

## 17. Quality gates (summary checklist)

### 16.1 R1 GA — public website

| Gate | Threshold | Source |
|---|---|---|
| Tenant isolation suite | 100 % tables pass | D-03 |
| Lighthouse Performance (mobile) | ≥ 90 on key pages, all themes | D-35 |
| Lighthouse Accessibility | ≥ 95; axe 0 serious/critical | D-36 |
| Load | 200 req/s, p95 < 500 ms, errors < 0.1 % | D-37 |
| Pentest | 0 open critical/high | D-37 |
| Usability | ≥ 4/5 editors, ≥ 90 % visitors meet task targets | D-38 |
| Restore drill | RTO ≤ 4 h, RPO ≤ 24 h | D-39 |
| Onboarding | 3/3 churches live in ≤ 2 h active work | D-34 |
| Pilot | 5 churches, ≥ 4 weeks, uptime ≥ 99.9 % | D-41 |
| Reviews | Pilot-clergy preset sign-offs + legal review complete | D-23, D-31 |
| Real-data gate | Per module: BE part, isolation, auth (+ encryption & access logging for sensitive modules) pass before real users | DoD #10 |
| Demo isolation | Demo deployment has no production credentials; 0 outbound provider calls | D-92 |
| Commercial | Card + transfer payment and invoice issuance pass in sandbox; diocesan bulk deal with ≥ 2 pilot parishes live | D-88, D-89, D-41 |

### 16.2 R2 GA — internal workspace (*Munkatér*)

| Gate | Threshold | Source |
|---|---|---|
| Tenant isolation suite incl. all workspace tables | 100 % pass | D-03, DoD #8 |
| Booking concurrency | 100 parallel conflicting requests → exactly 1 succeeds | D-60 |
| Visibility leakage | 0 non-public events / attachments on public surfaces | D-57, D-65 |
| HR encryption & email hygiene | 0 plaintext markers in DB dump; 0 sensitive content in emails/pushes | D-54, D-71 |
| Confidential access | 100 % of reads audit-logged; impersonation blocked | D-74 |
| Diocesan isolation | 0 rows from non-HR tables, non-delegated categories and unlinked parishes | D-84 |
| Workspace performance | Interactive ≤ 1 s p75; month view ≤ 500 ms | D-53, D-58 |
| Offline | Downloaded plan + attachments open offline | D-69 |
| Accessibility | axe 0 serious/critical on all workspace routes | D-78 |
| Pentest (workspace) | 0 open critical/high | D-78 |
| Legal review | Retention defaults + employee/volunteer notices signed off | D-78 |
| Usability | Volunteer, worship-leader, HR-handler targets met | D-60, D-66, D-78 |
| Pilot | 3 churches, ≥ 6 weeks, 0 double bookings, ≥ 80 % plans approved ≥ 48 h ahead | D-78 |
