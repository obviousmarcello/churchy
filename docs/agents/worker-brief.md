# Worker brief (delegated agents)

Standing rules for an agent that a coordinating session delegates one task to. The task prompt says only what is specific to the task, and points here for the rest. The goal is to finish the task with as few tokens as possible without lowering the Definition of Done.

## Setup

1. `git fetch origin <base-branch> && git reset --hard FETCH_HEAD && pnpm install`. The task prompt names the base branch.
2. `CLAUDE.md` is already in your context. Don't re-read it.

## Reading: targeted, not whole documents

- **PRD, SDD and DELIVERABLES:** `grep -n` for the IDs and section numbers the task names (`D-xx`, `FR-xxx`, `§nn`), then read only those line ranges. Never read a whole doc.
- **`DESIGN.md`:** about 9,400 words, so never read it whole. Find what you need with `grep -n "^## \|^### " DESIGN.md`, then read only the section for the surface you build. Usually that is Components, plus Colors or Layout when you add a new pattern.
- **UI work:** read `docs/agents/ui-patterns.md` once.
- **Code:** prefer `grep -n` plus a small `sed -n 'a,bp'` over opening whole files. Follow one existing example of the pattern; don't survey every caller.
- **Command output:** pipe test, build and grep output through `tail`, `grep -E "FAIL|error|passed"` or `head`. Never let a full log into the context. Write long logs to a file and grep the file.

## Building

- Reuse before writing. The task prompt lists the known helpers, so don't rediscover them.
- Keep edits to shared registries additive and one line each, to keep merges cheap. Shared registries include `packages/contracts/src/registry.ts`, `index.ts`, `testing/index.ts`, `data-mock/src/repositories.ts`, `seed/church.ts`, the policy action lists, `lib/app-nav.ts` and `messages/hu.json`.

## Verifying: lean

1. During work, run `pnpm check --base <base-branch>`, or a single test file.
2. If `packages/policy` changed: run `pnpm --filter @churchy/policy test` and regenerate `MATRIX.md`.
3. If contracts changed: run `pnpm test:contract`.
4. Build once, when E2E is needed: `env -u AWS_ACCESS_KEY_ID -u AWS_SECRET_ACCESS_KEY -u AWS_SESSION_TOKEN pnpm build`.
5. Run E2E only for your new or changed specs plus at most two neighbouring specs the task names, on the ports the task gives, with `--trace off`. Never run the full suite; CI does.
6. Screenshots:
   - Only for new screens, at 390 and 1440, in one colour scheme.
   - Look at each one once.
   - Skip screenshots for changes that don't change layout.
7. Don't re-run a passing step after a format-only change.

## Reporting: 250 words maximum

Use this shape, with no preamble and no restating of the task:

```
Commit: <sha> on <branch> (not pushed)
Done: <one line per acceptance criterion: met / BE part / not done>
Key files: <5–10 paths>
Tests: <command → result>, failures quoted verbatim
Decisions: <only choices the coordinator must know>
Leftovers / security notes: <bullets>
```

Never paste diffs, file contents or long logs into the report.

## Commits

- English commit messages.
- Don't push. The coordinator merges, verifies and pushes.
- End each commit message with the trailer lines given in the task prompt.

## For the coordinator

- **Task prompts:** keep them short. Give the goal, the owner's decisions, the known helpers with file paths, the doc IDs to grep, the E2E specs and ports, and the trailer lines. Point to this brief for everything else, and don't repeat rules from it or from `CLAUDE.md`.
- **Workers:**
  - At most two at a time.
  - Don't run two workers that both add a repository or policy actions in parallel unless the work is urgent. Merge conflicts in the shared registries cost a re-verification.
- **Model choice:**
  - A cheap model (Haiku) for read-only searches, inventories and mechanical edits: renames, string moves, conflict-free merges.
  - A mid model (Sonnet) for building.
  - The strongest model only for planning and review.
- **Reports:** don't re-explain a worker's report back to the worker. Read the report, then merge.
- **After a clean merge:** run typecheck plus the merged features' specs.
- **After a conflicted merge:** also run the policy tests and `pnpm check --only test,lint`.
- **Repeated context:** prefer resuming a stopped worker (`SendMessage`) over starting a new one. A new worker has to rebuild its context from scratch.
