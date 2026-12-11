/**
 * The notification service (D-54, SDD §26.1). One call fans a message out to its recipients:
 *
 * - per-person preferences per kind and channel (`NotificationRepo.getPrefs`, defaults from the
 *   SDD table when nothing is stored);
 * - the in-app notification is created immediately; email and push are appended to the stored
 *   outbox, held with `notBefore` = 07:00 Budapest during quiet hours (22:00–07:00);
 * - `batchKey`: a delivery with the same key to the same person within 10 minutes folds into the
 *   first one (D-54 AC3 — 5 plan edits become 1 notification);
 * - digest kinds (the person's `digest` flag) are not sent individually: only the in-app
 *   notification is created and the daily `notify-digest` job mails the summary;
 * - `dedupeKey` is claimed through `jobMarkers`: a repeated call sends nothing;
 * - params must be short scalars (`assertSafeParams`, D-54 AC4): no HR/pastoral text.
 *
 * Decisions live in `./rules.ts` (pure). Nothing here logs recipients or content.
 */
import {
  LONG_TEXT_PARAMS,
  assertSafeParams,
  ContractError,
  type Ctx,
  type NotificationKind,
  type NotificationPref,
  type OutboxChannel,
  type OutboxEntry,
  type OutboxParams,
  type OutboxRecipient,
  type OutboxTemplate,
  type Repositories,
} from "@churchy/contracts";
import {
  isFoldedIntoBatch,
  quietHoursEnd,
  recipientKey,
  resolveChannels,
  sameRecipient,
  type BatchCandidate,
} from "./rules";

export type NotifyInput = {
  kind: NotificationKind;
  recipients: OutboxRecipient[];
  template: OutboxTemplate;
  /** Short scalars only; never HR/pastoral text. */
  params: OutboxParams;
  /** App path, e.g. `/munkater/beosztas/...`. */
  link?: string;
  /** Edits with the same key within 10 minutes fold into one notification. */
  batchKey?: string;
  /** Claimed through `jobMarkers`; a repeat call sends nothing. */
  dedupeKey?: string;
};

export type NotifyResult = { sent: number; skipped: number };

/** Link of in-app notifications when the caller gives none. */
const DEFAULT_LINK = "/munkater";
const LINK_RE = /^\/(?!\/)\S*$/;
/** How many recent notifications / outbox entries are looked at for batching. */
const BATCH_LOOKBACK = 50;

type Target = {
  recipient: OutboxRecipient;
  userId: string | null;
  personId: string | null;
};

export async function notify(
  job: { ctx: Ctx; repos: Repositories; now: Date },
  input: NotifyInput,
): Promise<NotifyResult> {
  const { ctx, repos, now } = job;
  if (ctx.tenantId === undefined) {
    throw new ContractError("CONTEXT", "notify() needs a tenant context");
  }
  const tenantId = ctx.tenantId;

  assertSafeParams(input.params, LONG_TEXT_PARAMS[input.template]);
  if (input.link !== undefined && !LINK_RE.test(input.link)) {
    throw new ContractError("VALIDATION", "The notification link must be an app path");
  }
  if (input.batchKey !== undefined && input.batchKey.length > 120) {
    throw new ContractError("VALIDATION", "The batch key is too long");
  }

  const unique = new Map(input.recipients.map((r) => [recipientKey(r), r] as const));
  const recipients = [...unique.values()];

  if (input.dedupeKey !== undefined && !(await repos.jobMarkers.claim(ctx, input.dedupeKey))) {
    return { sent: 0, skipped: recipients.length };
  }

  const link = input.link ?? DEFAULT_LINK;
  const params: OutboxParams = {
    ...input.params,
    link,
    ...(input.batchKey === undefined ? {} : { batchKey: input.batchKey }),
  };
  const notBefore = quietHoursEnd(now) ?? undefined;

  // The tenant's recent outbox entries, read once, for batching of person/persona recipients.
  const recentOutbox: OutboxEntry[] =
    input.batchKey === undefined ? [] : await repos.outbox.list(ctx, { limit: 200 });

  let sent = 0;
  let skipped = 0;
  for (const recipient of recipients) {
    const target = await resolveTarget(ctx, repos, recipient);
    if (target === null) {
      skipped += 1;
      continue;
    }
    const personalCtx = target.userId === null ? null : actorCtx(ctx, target);

    if (input.batchKey !== undefined) {
      const candidates: BatchCandidate[] = recentOutbox
        .filter((e) => e.template === input.template && sameRecipient(e.recipient, recipient))
        .map((e) => ({ batchKey: batchKeyOf(e.params), at: e.at }));
      if (personalCtx !== null) {
        const recent = await repos.notifications.list(personalCtx, { limit: BATCH_LOOKBACK });
        for (const n of recent) {
          if (n.kind === input.kind) {
            candidates.push({ batchKey: batchKeyOf(n.payload), at: n.createdAt });
          }
        }
      }
      if (isFoldedIntoBatch(input.batchKey, candidates, now)) {
        skipped += 1;
        continue;
      }
    }

    const pref = personalCtx === null ? undefined : await prefOf(repos, personalCtx, input.kind);
    const decision = resolveChannels(input.kind, pref, target.userId !== null);
    if (!decision.inApp && decision.outbox.length === 0) {
      skipped += 1;
      continue;
    }

    if (decision.inApp && target.userId !== null) {
      await repos.notifications.create(ctx, {
        userId: target.userId,
        kind: input.kind,
        link,
        payload: inAppPayload(params, LONG_TEXT_PARAMS[input.template]),
      });
    }
    for (const channel of decision.outbox) {
      await repos.outbox.append(
        ctx,
        entryFor(channel, input.template, recipient, tenantId, params, notBefore),
      );
    }
    sent += 1;
  }
  return { sent, skipped };
}

function entryFor(
  channel: OutboxChannel,
  template: OutboxTemplate,
  recipient: OutboxRecipient,
  tenantId: string,
  params: OutboxParams,
  notBefore: string | undefined,
) {
  return {
    channel,
    template,
    recipient,
    tenantId,
    params,
    ...(notBefore === undefined ? {} : { notBefore }),
  };
}

/** In-app payloads hold short scalars only: the long-text params of a template go to the email alone. */
const inAppPayload = (params: OutboxParams, longTextKeys: readonly string[] = []): OutboxParams =>
  Object.fromEntries(Object.entries(params).filter(([key]) => !longTextKeys.includes(key)));

const batchKeyOf = (params: Record<string, unknown>): string | undefined =>
  typeof params.batchKey === "string" ? params.batchKey : undefined;

/** The login and person behind a recipient; `null` for a person that does not exist or is inactive. */
async function resolveTarget(
  ctx: Ctx,
  repos: Repositories,
  recipient: OutboxRecipient,
): Promise<Target | null> {
  switch (recipient.kind) {
    case "persona":
      return { recipient, userId: null, personId: null };
    case "person": {
      const person = await repos.people.get(ctx, recipient.personId);
      if (person === null || !person.active) return null;
      return { recipient, userId: person.userId, personId: person.id };
    }
    case "user": {
      const person = await repos.people.getByUserId(ctx, recipient.userId);
      if (person !== null && !person.active) return null;
      return { recipient, userId: recipient.userId, personId: person?.id ?? null };
    }
  }
}

/** A tenant ctx acting as the recipient: preferences and notifications are scoped to the actor. */
function actorCtx(ctx: Ctx, target: Target): Ctx {
  return {
    tenantId: ctx.tenantId as string,
    actor: { userId: target.userId, personId: target.personId },
  };
}

async function prefOf(
  repos: Repositories,
  personalCtx: Ctx,
  kind: NotificationKind,
): Promise<NotificationPref | undefined> {
  const prefs = await repos.notifications.getPrefs(personalCtx);
  return prefs.find((p) => p.kind === kind);
}
