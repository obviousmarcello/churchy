# Background jobs worker (music merge phase 8c)

The scheduled work of the music module runs in a **worker process of its own**, next to the web app: `pnpm worker`
(`apps/web/server/jobs/main.ts`, run with `tsx` and `apps/web/tsconfig.worker.json`, which turns `server-only` into an empty
module). The queues and the schedules live in the schema `pgboss` of the database ([pg-boss](https://github.com/timgit/pg-boss),
the job runner of the stack, SDD §3; it is the only dependency added for the jobs).

## Jobs (all `Europe/Budapest`; each runs for every church in turn, one church's failure never stops the others)

| Queue                     | When                           | Work                                                                                                                                                                                                    |
| ------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `music-due-notifications` | every 15 minutes               | event reminders and setlists that are due (`sendDueNotifications`; outbox entries and web push)                                                                                                         |
| `music-rights-research`   | every 10 minutes, 00:00-04:59  | AI research of the song rights: only for churches whose superadmins switched it on, with the plan's cap (`entitlements().musicResearchPerMonth`) and their nightly limit; the platform `ANTHROPIC_API_KEY` |
| `music-cleanup-hourly`    | minute 7 of each hour          | stray files, unused image sets and announcements, projection controllers not seen for 23 h, scripture verses older than a day                                                                           |
| `music-cleanup-nightly`   | 03:17                          | courses and lessons removed more than 90 days ago, course images that no course uses                                                                                                                    |
| `site-builder-purge`      | minute 23 of each hour         | deletes expired, not applied site builder drafts (`site_drafts`); uses `DATABASE_URL_PLATFORM`, does nothing without it ([site-builder.md](site-builder.md))                                              |

## Workspace jobs

The jobs of the workspace (rooms, rota reminders, service plans, events, HR, digests) are not music jobs: they go through
the repository interfaces (`@churchy/contracts`), with the adapter selected per module like the web app, so the same job runs
against the mock store in the demo and against the database in the worker.

- **Runner** (`server/jobs/workspace/runner.ts`). A job is a function for ONE church: `run({ ctx, repos, now, tenantId })`
  returning `{ done, failed? }`. `runForEachTenant(deps, name, run)` calls it for every church in turn with
  `systemCtx(tenantId)`; one church's failure is logged and counted and never stops the others. Logs carry counts and church
  ids only. `main.ts` creates the queue, the schedule (`Europe/Budapest`) and the worker of every entry of `WORKSPACE_JOBS`
  (`server/jobs/workspace/registry.ts`: `{ queue, cron, run }`; each job module adds one line).
- **System actor.** `systemCtx` (`packages/contracts/src/ctx.ts`) is a tenant ctx whose actor is the fixed system user
  `SYSTEM_USER_ID` with no person. It is not anonymous (writes are allowed), owns no notifications, and grants no permission:
  `can()` is built from a session, never from a ctx. `isSystemActor(ctx)` tells it apart.
- **Markers** (module `jobMarkers`, table `job_markers (tenant_id, key, claimed_at)`, primary key `(tenant_id, key)`, migration
  0039). `claim(ctx, key)` returns `true` for the first caller and `false` afterwards (one `INSERT ... ON CONFLICT DO NOTHING`,
  safe for retries and overlapping runs). Keys are `"<queue>:<entity id>:<variant>"`, e.g. `rota-reminders:<assignmentId>:3d`.
  Claim before doing the work for an entity; markers hold no content.
- **Demo.** The worker is off in demo mode, so the demo panel (the *Demo* chip) has *Esedékes feladatok futtatása*: it runs every
  registered job once for the demo churches against the visitor's own store at the demo clock (`runDueWorkspaceJobs(sessionId, now)`
  in `server/jobs/workspace/demo.ts`, through the demo-only server action `runDueJobs`). Time travel plus this button shows the
  reminders and locks; pressing it twice repeats nothing, because the markers live in the session's store. *Visszaállítás* clears them.

### Service lifecycle jobs (D-63, D-68)

| Queue                  | Cron (Budapest)  | What it does                                                                                                                                                                                              |
| ---------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `occurrences-materialize` | 02:15            | `ensureOccurrence` for every service the schedule engine yields for the next 8 weeks (idempotent).                                                                                                        |
| `occurrences-sync`     | every 5 minutes  | Marks future occurrences cancelled or moved by a schedule exception and notifies the plan leader and the assigned team once (`notify()`, dedupe per occurrence and change). *Áthelyezés* on the plan page moves plan and team. |
| `plan-auto-lock`       | minute 5 hourly  | Locks approved plans 6 h after the service and writes `song_usages` (one per distinct song); catches up a missing usage write for plans locked in the last 3 days.                                         |
| `plan-change-summary`  | every 10 minutes | One summary of the edits made to an approved plan since approval (counts only) once the plan has been quiet for 10 minutes; the same state is announced once.                                            |

### Rota jobs (D-67)

- **`rota-reminders`** (hourly, `server/jobs/workspace/rota-reminders.ts`, D-67 AC4). Reminds the assigned person of a requested or
  accepted duty 1 day (duty within 24 h) and 3 days (24-72 h) before; each reminder once per duty (`notify()` `dedupeKey`
  `rota-reminders:<assignmentId>:3d|1d`), quiet hours applied by `notify()`. A pending duty's email carries the one-tap links.
- **One-tap links** (`/valasz/<token>`, D-67 AC2). Signed with `ROTA_LINK_SECRET` (at least 32 characters, e.g.
  `openssl rand -base64 32`; the worker and the web app need the same value). Without it no link is made and none is accepted: the
  message goes out with its app link only. Demo mode derives a fixed demo-only secret. Tokens: HMAC-SHA256, one purpose (accept or
  decline) for one assignment, 14 days, single use through a `jobMarkers` key `one-tap:<assignmentId>:<hash of the signature>`.
  Rotating the secret invalidates all links in flight.

### Event and HR jobs (D-59, D-72)

- **`event-reminders`** (`*/15 * * * *`, D-59). Invitees of an event who did not answer *no* get a reminder at every offset set in
  `event_reminders` (kind `eventReminder`, template `event.reminder`: start time and link only). Recurring events are reminded per
  occurrence. A reminder is sent once `start − offset` has passed and for 30 minutes after it (two runs); marker
  `event-reminders:<event>:<occurrence start>:<person>:<offset>`, so a moved event is reminded again at its new time.
- **`hr-sla`** (`0 * * * *`, D-72 AC2). For open tickets of categories with an SLA: at 75 % of the SLA (working hours) the current
  handler (current approval step's approvers, else the assignee, else the category's handlers) gets `hr.slaReminder`; when it is
  overdue they and every other `can()`-eligible handler get `hr.slaOverdue`. References and links only. Confidential tickets reach only
  the scoped confidential handlers and nothing is sent while `ws.hr.confidential` is off. Marker
  `hr-sla:<ticket>:<status>-<step>:75|100` (via `notify()`'s `dedupeKey`).

## Starting it

```bash
# environment of the worker (never committed; same secrets as the web app)
export DATABASE_URL=...            # or PGBOSS_DATABASE_URL, see below
export SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... SUPABASE_JWT_SECRET=...   # the music data of a church
export ANTHROPIC_API_KEY=...       # the AI research (optional: without it the research job does nothing)
export VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:...     # web push (optional)
pnpm worker                        # runs until SIGTERM/SIGINT (a graceful stop)
```

Run exactly one worker process per environment (a second one is harmless: pg-boss hands each job to one worker, but
both would do the schedule bookkeeping). Under a process manager (systemd, a container) restart it on exit.

- **Connection.** `PGBOSS_DATABASE_URL`, else `DATABASE_URL`. pg-boss creates and migrates its schema `pgboss`, and holds a
  session: use a **direct connection or Supabase's session-mode pooler (port 5432), never the transaction pooler (6543)**. The worker
  also reads the list of churches (`tenants`, a platform table that the app role `churchy_app` cannot read), so the role must be
  the database owner or a role with `select` on `tenants` and `create` on the database. The data of a church is read only through that
  church's tenant token (RLS applies as in a request; `createMusicJobClient` mints a fresh token for every request).
- **Demo mode.** With `DEMO_MODE=1` the worker prints "Background jobs are off in demo mode" and exits: nothing is scheduled and no
  database is used. The demo also refuses to start with `PGBOSS_DATABASE_URL` set (`lib/demo/safety.ts`). Without a database or the
  Supabase settings it prints which one is missing and exits.
- **Outbox.** Churchy has no mail transport yet: the notification mails are appended to the outbox of the process that sends them
  (SDD §4.4), which for the worker is the worker's own process memory. They are therefore only visible in the demo (web process). Real
  delivery needs the real outbox (a table and a sender) first; push is real (web-push) when the `VAPID_*` variables are set.
- **Secrets.** The worker never logs data: lines carry counts and church ids. Nothing is committed; the keys are environment only.

## Checks

`pnpm --filter @churchy/web test` (config, per-church isolation and the job steps with fakes), `TEST_DATABASE_URL=... pnpm test:isolation`
(`list_due_notifications`, `claim_songs_for_rights_research`, course purge). Verified by hand on a disposable Postgres: the worker
starts, creates `pgboss`, registers the four schedules and dispatches a job to every church. Not verified here: a real run against a
Supabase project (no project in this environment).
