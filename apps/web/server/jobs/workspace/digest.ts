/**
 * Daily notification digest (D-54 AC1, SDD §26.1). Every day at 07:00 Budapest, each person who
 * set `digest` for some kinds gets ONE email with the counts of their unread notifications of
 * those kinds from the last 24 hours (template `notify.digest`: counts per kind and a link, never
 * the content of a notification — D-54 AC4). Kinds with the digest flag are not sent individually
 * (`notify()` only creates the in-app notification for them).
 *
 * Idempotent per person and Budapest day through `jobMarkers`, so a re-run or a retry sends
 * nothing twice. Registered by appending `digestJob` to `WORKSPACE_JOBS` in `registry.ts`.
 */
import type { NotificationKind } from "@churchy/contracts";
import { todayInBudapest } from "@churchy/hu";
import type { JobContext, JobResult } from "./runner";
import type { WorkspaceJob } from "./registry";
import { digestKindSummary, isInDigestWindow } from "../../notify/rules";

const QUEUE = "notify-digest";
/** Where people read their notifications. */
const DIGEST_LINK = "/munkater/ertesitesek";
const UNREAD_LIMIT = 500;

async function runDigest(job: JobContext): Promise<JobResult> {
  const { ctx, repos, now, tenantId } = job;
  const day = todayInBudapest(now);
  const people = await repos.people.list(ctx, { active: true });
  let done = 0;
  let failed = 0;

  for (const person of people) {
    if (person.userId === null) continue;
    const personalCtx = { tenantId, actor: { userId: person.userId, personId: person.id } };
    try {
      const prefs = await repos.notifications.getPrefs(personalCtx);
      const digestKinds = new Set<NotificationKind>(
        prefs.filter((p) => p.digest).map((p) => p.kind),
      );
      if (digestKinds.size === 0) continue;

      const unread = await repos.notifications.list(personalCtx, {
        unreadOnly: true,
        limit: UNREAD_LIMIT,
      });
      const kinds = unread
        .filter((n) => digestKinds.has(n.kind) && isInDigestWindow(n.createdAt, now))
        .map((n) => n.kind);
      if (kinds.length === 0) continue;

      if (!(await repos.jobMarkers.claim(ctx, `${QUEUE}:${person.userId}:${day}`))) continue;
      await repos.outbox.append(ctx, {
        channel: "email",
        template: "notify.digest",
        recipient: { kind: "user", userId: person.userId },
        tenantId,
        params: { count: kinds.length, kinds: digestKindSummary(kinds), link: DIGEST_LINK },
      });
      done += 1;
    } catch {
      // One person's failure never stops the others; the runner logs counts only (no names).
      failed += 1;
    }
  }
  return { done, failed };
}

export const digestJob: WorkspaceJob = { queue: QUEUE, cron: "0 7 * * *", run: runDigest };
