# Product

<!-- impeccable:product-schema 1 -->

Churchy is a hosted, multi-tenant platform for Hungarian churches. This file is the shared product record for every app and package in the repo. The full source of truth is `docs/01-PRD.md` (what and why), `docs/02-SDD.md` (how) and `docs/03-DELIVERABLES.md` (what to build next). If this file and those docs disagree, the docs win.

## Platform

web

The public sites are server-rendered web pages. The workspace (_Munkatér_) is an installable, offline-capable PWA used mostly on phones. Native apps are a non-goal.

## Users

Each church is a tenant, and its users fall into three groups.

**Public visitors** use the church's public website, mostly on a phone:

- **Regular members**, often 50 or older, want service times, the weekly announcements, events and the livestream link.
- **Newcomers and seekers** want to know where and when, what to expect, and who to contact.
- **Life-event visitors** need a baptism, wedding, funeral, confirmation or First Communion. They want the requirements, documents, steps and a way to submit a request.
- **Tourists** want opening hours, history, accessibility, the address and parking.
- **Supporters** want the bank account, the payment reference, the 1% tax designation number and online giving.

**Church administrators** use the admin:

- **The pastor** owns the site but has little time. They approve content, post a short message and see incoming requests.
- **The office administrator** is part-time staff. They upload the weekly announcements, update the schedule and handle requests.
- **The volunteer editor** is often the one "tech-savvy" member. They post news, events and photos and customize the look.
- **Group leaders** edit only their own group's page and events.

Editors are often elderly volunteers or busy clergy.

**Workspace users** (_Munkatér_, R2) are:

- **Employees** (office manager, sacristan, cantor, catechist, caretaker) work on the office PC and a phone.
- **Volunteers** aged 14 to 80 use only a phone, a few times a month. They want their next assignments, one-tap accept or decline, and the files.
- **Worship leaders and cantors** build music plans, schedule musicians and upload sheet music.
- **Musicians and singers** practise from sheet music and reference audio, and use a stage view on the day.
- **Facility managers** approve room bookings.
- **HR handlers** process requests confidentially.
- **Leaders** approve with one tap.

**Diocesan HR officers** use the diocesan HR portal (`/egyhazmegye`). They handle HR for many parishes from one login, without seeing any of the parishes' other data.

**The platform operator** uses the platform console to provision churches, manage domains, handle billing and give support.

## Product Purpose

Most Hungarian church websites are stale volunteer-built sites, broken WordPress installs or only a Facebook page. Their service schedule is often wrong, and a wrong schedule is the most damaging failure a church website can have. Internal coordination happens through phone calls, paper rotas, chat groups and spreadsheets.

Churchy gives every Hungarian congregation:

- a trustworthy, accessible, up-to-date Hungarian website, set up by configuration rather than code;
- behind the website, a lightweight, church-shaped workspace for calendars, room booking, worship and music planning, rotas and HR requests.

The website and the workspace share one login, one people directory and one calendar.

Vision: _every Hungarian congregation can have a trustworthy, beautiful, up-to-date website in an afternoon, and keep it current in five minutes a week._

Success means:

- **Setup:** a church goes live in 2 hours or less.
- **Next service:** a visitor finds it from the home page within one screen and 10 seconds.
- **Weekly upkeep:** takes 10 minutes or less.
- **Worship team:** a member reaches their full service plan within 2 taps, offline too.
- **Rooms:** double bookings are impossible.
- **HR:** every request has an owner, a status and an SLA.

The success metrics are in PRD §10.

## Positioning

Churchy is built for Hungarian churches specifically. Generic site builders are not.

- **Denominations come from presets.** Roman Catholic, Greek Catholic, Reformed, Lutheran, Baptist/free church, Unitarian and general presets set the terminology, modules, rites, service types and home-page layout. A Reformed congregation never sees _szentmise_, and a Catholic parish never sees _presbitérium_. Every term can be overridden per church.
- **The service schedule is computed, not typed.** A rules-based schedule engine handles seasonal variants, exceptions and Hungarian moveable feasts.
- **Hungarian conventions are built in.** This covers dates, names, addresses, phones, bank accounts, collation and the _a/az_ article. Compliance is built in too: _Impresszum_, privacy notice, GDPR special-category data and WCAG 2.1 AA.
- **One codebase serves every church**, with no per-church forks. Customization is structured, not drag-and-drop, so quality and accessibility hold.

## Operating Context

- **Public sites** run on a neutral, unbranded domain or the church's own custom domain. They set no cookies.
- **Admin, workspace and diocesan portal** run on the branded app domain `<church>.churchy.hu`.
- **Sunday morning** is the traffic peak. Visitors are often on low-end phones over mobile data.
- **Weekly announcements** (_Hirdetések_) are tied to a Sunday date. They are often uploaded as a PDF and printed.
- **The office still works on paper** in places. A request can be exported as a PDF.
- **Worship teams** use the stage view on a phone or tablet during the service, sometimes offline.
- **Volunteers without email**, such as children and some elderly people, are managed by their team leader.

## Capabilities and Constraints

- **R1, the public website:**
  - home page, service schedule (_miserend_ / _istentiszteleti rend_), locations, news, weekly announcements, events (with iCal), static pages, contact, clergy and staff, rites with request forms, support/giving info, legal pages;
  - P1 and P2 modules on top: groups, sermons, livestream, gallery, search, documents, newsletter, online giving through Barion, mass intentions, funeral notices.
- **R1, admin and customization:**
  - admin in plain Hungarian with large targets and a dashboard of one-click tasks;
  - a request inbox, draft/publish/schedule, and a schedule editor with an 8-week preview;
  - module toggles, a navigation editor and a home-page composer;
  - three curated themes (_Klasszikus_, _Letisztult_, _Közösségi_) with per-church colors, logo and a font pairing from a curated list; colors that fail WCAG AA contrast cannot be saved.
- **R2, the workspace (_Munkatér_):**
  - internal calendars, conflict-free room and resource booking, worship and music planning with attachments (Hungarian H/B notation), volunteer rotas, HR request tickets with approvals and SLAs;
  - the diocesan HR portal.
- **Platform:**
  - provisioning wizard, onboarding checklist, free and paid plans (with entitlements), diocesan bulk deals, Barion billing.
- **Language:**
  - the UI is Hungarian only, using the informal address (_tegező_) everywhere, public sites included;
  - every string lives in `messages/hu.json`;
  - code, docs and PRs are in English.
- **Terminology:** denomination terms always come from presets (`t.term()`), never hard-coded.
- **Formatting:**
  - dates, times, names (family name first), addresses, phones and bank accounts are formatted through `packages/hu`;
  - the timezone is Europe/Budapest, and weeks start on Monday.
- **Permissions:** what the UI shows is decided by `can()`, never by role checks.
- **Delivery:** frontend-first. Screens run against a mock adapter with fictitious demo data, and backends switch on module by module. "Demo-complete" is not "done".
- **Non-goals:**
  - payroll, accounting, parish registers, time tracking, real-time chat, native apps;
  - a free-form page builder;
  - multi-language public sites in v1.
- **Undecided:** the neutral public domain name, exact prices, and the named pilot partners.

## Brand Commitments

- **The church comes first; Churchy stays quiet.**
  - A public site belongs to the church. It carries the church's name, logo and chosen theme, and no Churchy branding except the small _„Készült a Churchy-vel”_ footer credit on the free plan.
  - Churchy's own identity appears only on its own surfaces: the landing page, login, admin and workspace chrome, and the platform console. Even there it stays understated, in service of the church's work.
- **The product's own look is the category standard, played straight** (decided 2026-12-01). Churchy's product surfaces follow familiar patterns at the finish of Linear, Things and Notion (app), Squarespace and Framer (builder and landing), Planning Center (church-specific) and Stripe and Vercel (copy and demos). No ironic twist, no quirks. None of the pre-2026-12 look (cream, Cormorant Garamond, burgundy, the robot illustration) is a commitment. Church themes are each church's voice and get their own direction work. Plan: `.scratch/redesign/spec.md`.
- **Religious symbols:** none in Churchy's own chrome. In church themes, the denomination preset decides what is allowed; the Reformed preset stays aniconic.
- **Voice:**
  - plain, warm, informal Hungarian (_tegező_), with no jargon;
  - respectful of every denomination's vocabulary;
  - never suffixes a user-provided name in generated text.

## Evidence on Hand

- **None yet.** All content in the repo is fictitious demo data (`packages/data-mock`, demo seed in `packages/db`), spread across demo churches of several denominations.
- **Not yet available:** named pilot churches, testimonials, usage numbers, press, real church photos and a Churchy logo.
- **Rule for future work:** don't invent customers, quotes, statistics or endorsements, and never add real names, emails, phone numbers or pastoral, HR or health content.
- **Reference material:** earlier UI captures in `docs/ui-redesign/` (before/after, landing, public) are history, not approved direction.

## Product Principles

1. **The next service is sacred.** Correct, current service times, found in seconds, outrank everything else on a public site.
2. **Built for the least technical editor.** If a 70-year-old volunteer can't do the weekly update in a few minutes on their own, the design has failed.
3. **The church's voice, not ours.** Denomination, terminology and identity belong to each congregation, and Churchy recedes.
4. **Trust by construction.** Pastoral, HR and health data are sensitive by default. Privacy, accessibility and legal compliance are built in, not bolted on.
5. **Enter once, use everywhere.** One login, one people directory, one calendar, and the same schedule on the website and in the workspace.

## Accessibility & Inclusion

- **Standard:** WCAG 2.1 AA for public sites and admin. Lighthouse Accessibility must reach 95 or more, and axe must report 0 serious or critical issues on every new route.
- **Baseline:** text is at least 16 px (the theme base is 17 px), pages support 200 % zoom, and everything works by keyboard and with a screen reader.
- **Users:** many are older (50+ members, elderly editors, volunteers up to 80). They use low-end phones and slow mobile connections.
- **Reading without scripts:** public pages work without JavaScript for reading content.
- **Admin:** core admin tasks can be done fully on a phone.
- **Embeds:** YouTube and Maps load only after a click, with no tracking.
