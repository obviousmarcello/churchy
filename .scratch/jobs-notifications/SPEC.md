# Workspace jobs, notifications & worship features — shared build spec

Status: ready-for-agent

Scope: D-54 (rules only, no PWA), D-59, D-60/61/62 jobs, D-63, D-64 CSV, D-65, D-67, D-68, D-69 (offline plans only), D-70, D-71 AC4, D-72 reminders.
Out of scope: PWA shell/manifest (D-55), real SMTP sending, real storage provisioning, switching any module to `db`.

## Build rules for every agent (this pass)

- **Build only. Do not run tests, lint, typecheck, `pnpm check`, builds or E2E. Do not write test files** — a separate pass adds tests after wave 3.
- Do not run `pnpm install`; write code as if dependencies are installed. No new runtime dependencies unless unavoidable — if you add one, say why in your report.
- Follow `CLAUDE.md` and `docs/agents/ui-patterns.md`: repository interfaces from `@churchy/contracts` only, `can()` / `withPolicy` for permissions, all UI strings in `messages/hu.json` (informal _tegező_), `packages/hu` for dates/names, `Europe/Budapest` for all date logic, `t.term()` for denomination terms, no real personal data, no HR/pastoral content in notifications or logs (reference + link only).
- A contract change must be implemented in **both** adapters (`packages/data-mock` and `packages/db`).
- New tables: Drizzle schema in `packages/db/src/schema/*`, hand-written SQL migration `packages/db/migrations/<your number>_<tag>.sql` + `migrations/down/<tag>.sql`, classify in `packages/db/src/table-scopes.ts`, `tenant_isolation` policy + grant to `churchy_app`. Add the journal entry in `migrations/meta/_journal.json`. **Do not** run `db:generate` and do not write snapshot files; the integrator regenerates snapshots at the end.
- Strings: add keys only under your own namespace in `messages/hu.json` (see table) to keep merges clean.
- Commit on your worktree branch with clear English messages. Do not push. Report: files added/changed, contract changes, migration, anything left undone or any doc conflict.

## Ownership

| Agent               | Wave | Migration | `hu.json` namespace      | Job files                                                  |
| ------------------- | ---- | --------- | ------------------------ | ---------------------------------------------------------- |
| F1 jobs framework   | 1    | 0039      | `jobs`                   | `apps/web/server/jobs/workspace/{runner,registry,demo}.ts` |
| F2 notifications    | 1    | 0040      | `notify`                 | `apps/web/server/notify/*`, `jobs/workspace/digest.ts`     |
| A rooms             | 2    | 0041      | `roomJobs`               | `jobs/workspace/rooms-*.ts`                                |
| B service lifecycle | 2    | 0042      | `serviceLifecycle`       | `jobs/workspace/{occurrences,plan-lock}.ts`                |
| C rota              | 2    | 0043      | `rotaJobs`               | `jobs/workspace/rota-reminders.ts`                         |
| D events + HR       | 2    | 0044      | `eventInvites`, `hrJobs` | `jobs/workspace/{event-reminders,hr-sla}.ts`               |
| E attachments       | 3    | 0045      | `attachments`            | —                                                          |
| G song CSV          | 3    | —         | `songImport`             | —                                                          |
| H PDF & reports     | 3    | —         | `planReports`            | —                                                          |
| I offline plans     | 3    | —         | `offlinePlans`           | —                                                          |

## Interfaces fixed up front (F1 and F2 build them; everyone else codes against them)

### Job runner (F1) — `apps/web/server/jobs/workspace/runner.ts`

```ts
import type { Ctx, Repositories } from "@churchy/contracts";

export type WorkspaceJobDeps = {
  listTenantIds(): Promise<string[]>;
  repositories(): Repositories; // adapter selected per module, like the web app
  now(): Date; // demo clock in demo, real clock in the worker
  log(message: string): void; // counts + tenant ids only
  error(message: string, error: unknown): void;
};

export type JobContext = { ctx: Ctx; repos: Repositories; now: Date; tenantId: string };
export type JobResult = { done: number; failed?: number };

/** Runs `run` per tenant with a system ctx; one tenant's failure is logged and never stops the others. */
export function runForEachTenant(
  deps: WorkspaceJobDeps,
  name: string,
  run: (job: JobContext) => Promise<JobResult>,
): Promise<{ tenants: number; failed: number; done: number }>;

/** Tenant ctx for background work (actor marked as system; F1 decides the representation in packages/contracts/src/ctx.ts and documents it). */
export function systemCtx(tenantId: string): Ctx;
```

`apps/web/server/jobs/workspace/registry.ts`:

```ts
export type WorkspaceJob = {
  queue: string;
  cron: string;
  run(job: JobContext): Promise<JobResult>;
};
export const WORKSPACE_JOBS: WorkspaceJob[] = [/* each agent appends one line per job */];
```

`main.ts` schedules every `WORKSPACE_JOBS` entry (tz `Europe/Budapest`) through `runForEachTenant`.
`demo.ts`: `runDueWorkspaceJobs(sessionId, now)` runs every registered job once against the demo session's store at the demo clock, exposed as a demo-only button in the existing demo panel ("Esedékes feladatok futtatása").

### Idempotency (F1) — new contract module `jobMarkers`

```ts
interface JobMarkerRepo {
  /** Tenant ctx. true if `key` was not claimed before (and is now); false if already done. */
  claim(ctx: Ctx, key: string): Promise<boolean>;
}
```

Keys are namespaced: `"<queue>:<entity id>:<variant>"`, e.g. `"rota-reminders:<assignmentId>:3d"`. Table `job_markers (tenant_id, key, claimed_at)`, unique `(tenant_id, key)`.

### Outbox (F2) — new contract module `outbox`

Moves the mock's in-memory outbox behind a contract so the worker's messages are stored. Keep `OutboxEntry` / `OutboxRecipient` / `OutboxTemplate` / `OutboxParams` shapes from `packages/data-mock/src/outbox.ts`, moved into `packages/contracts/src/modules/outbox.ts`.

```ts
interface OutboxRepo {
  append(
    ctx: Ctx,
    entry: Omit<OutboxEntry, "id" | "at"> & { at?: string; notBefore?: string },
  ): Promise<OutboxEntry>;
  list(ctx: Ctx, options?: { limit?: number }): Promise<OutboxEntry[]>;
}
```

Existing mock callers keep working (the mock repo writes the same store the outbox viewer reads).

### Notify (F2) — `apps/web/server/notify/index.ts`

```ts
export type NotifyInput = {
  kind: NotificationKind; // add new kinds to NotificationKindSchema
  recipients: OutboxRecipient[];
  template: OutboxTemplate; // add new template keys + React Email template in packages/email
  params: OutboxParams; // short scalars only; never HR/pastoral text
  link?: string; // app path, e.g. /munkater/beosztas/...
  batchKey?: string; // edits with the same key within 10 min fold into one (D-54 AC2)
  dedupeKey?: string; // claimed through jobMarkers; a repeat call sends nothing
};
export function notify(
  job: { ctx: Ctx; repos: Repositories; now: Date },
  input: NotifyInput,
): Promise<{ sent: number; skipped: number }>;
```

It applies: per-person preferences per kind and channel, quiet hours 22:00–07:00 Budapest (push and email held with `notBefore` 07:00; in-app immediate), batching, the daily-digest flag, and a guard that rejects long free-text params (reuse the contract's rule). F2 also adds the `notify-digest` job.

Server actions that already append to the outbox directly may stay as they are; new code in waves 2–3 uses `notify()`.

## Waves

1. F1, F2 (parallel). 2. A, B, C, D (parallel, after wave 1 is merged). 3. E, G, I in parallel; H after B is merged (needs song usages).
   The integrator merges each wave into `claude/youthful-rubin-pburna`. After wave 3: snapshots regenerated, everything pushed to `dev` (user decision, 2026-12-11).
