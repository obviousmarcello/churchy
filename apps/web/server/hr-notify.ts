/**
 * HR ticket notifications (D-71 AC4, D-72, SDD §25.4–25.5), sent through `notify()`.
 *
 * Privacy: a message carries only the reference number and a link — never the subject, the
 * content, the requester's name or the category name (template `hr.*`, params `reference` +
 * `link`; `notify()` rejects long free text). Anonymous tickets have no requester, so nobody is
 * sent a receipt or an update.
 *
 * Who may be notified is decided by `can()`, never by role lists: every candidate is checked
 * against the ticket's policy resource with the actor their own session would have
 * (`tenantMemberActors`). For a confidential ticket (SDD §25.4) that leaves exactly the
 * `confidentialHandler`s scoped to the category (plus the requester): *Vezető*, other HR handlers
 * and the "hrHandlers" mailbox are never notified, and there is no fallback to a wider group when
 * nobody is scoped. The link of a confidential ticket opens the confidential inbox, which asks
 * for the reason (*Betekintés oka*) before anything is shown.
 *
 * Used by the server actions after the policy check and by the SLA job (`hr-sla.ts`).
 */
import {
  systemCtx,
  type Ctx,
  type HrCategory,
  type HrTicket,
  type OutboxRecipient,
  type Repositories,
} from "@churchy/contracts";
import { resolveChain, type ChainContext } from "@churchy/hr";
import { todayInBudapest } from "@churchy/hu";
import { can } from "@churchy/policy";
import { notify } from "@/server/notify";
import { leaderPersonIds, tenantMemberActors, type MemberActor } from "@/server/session";

export type HrNotifyDeps = { repos: Repositories; tenantId: string; now: Date };

/** The ticket's policy resource, as `server/hr.ts` builds it for the screens. */
export function hrTicketPolicyResource(tenantId: string, ticket: HrTicket, category: HrCategory) {
  return {
    tenantId,
    category: { id: category.id, key: category.key, confidential: category.confidential },
    requesterPersonId: ticket.requesterPersonId,
    handedOver: ticket.handover !== null,
  };
}

/** Where a recipient opens the ticket; confidential tickets go through the reason prompt. */
export const hrTicketLink = (ticket: Pick<HrTicket, "id" | "confidential">): string =>
  ticket.confidential ? "/munkater/hr/bizalmas" : `/munkater/hr/${ticket.id}`;

const person = (personId: string): OutboxRecipient => ({ kind: "person", personId });

/** People who may handle the ticket (`hr.ticket.handle`): scoped handlers, never the requester. */
export function eligibleHandlers(
  tenantId: string,
  ticket: HrTicket,
  category: HrCategory,
  actors: readonly MemberActor[],
): string[] {
  const resource = hrTicketPolicyResource(tenantId, ticket, category);
  const restrict = !category.confidential && category.handlerPersonIds.length > 0;
  return actors
    .filter((m) => can(m.actor, "hr.ticket.handle", resource))
    .filter((m) => !restrict || category.handlerPersonIds.includes(m.personId))
    .map((m) => m.personId);
}

/**
 * Who has to act on the ticket right now: the approvers of the current step while it waits for
 * approval, else its assignee, else every eligible handler. Each is checked against the policy.
 */
export async function currentHandlers(
  deps: HrNotifyDeps,
  ctx: Ctx,
  ticket: HrTicket,
  category: HrCategory,
  actors: readonly MemberActor[],
): Promise<string[]> {
  const { repos, tenantId, now } = deps;
  const handlers = eligibleHandlers(tenantId, ticket, category, actors);
  if (ticket.status === "jovahagyasra_var") {
    const today = todayInBudapest(now);
    const [profiles, members, people, absences] = await Promise.all([
      repos.absences.listStaffProfiles(ctx),
      repos.members.list(ctx),
      repos.people.list(ctx),
      repos.absences.list(ctx, { from: today, to: today, statuses: ["approved"] }),
    ]);
    const requester = ticket.requesterPersonId;
    const chain: ChainContext = {
      requesterId: requester,
      managerId:
        requester === null
          ? null
          : (profiles.find((p) => p.personId === requester)?.managerPersonId ?? null),
      leaderIds: leaderPersonIds(members, people),
      hrHandlerIds: category.handlerPersonIds,
      absentIds: new Set(absences.map((a) => a.personId)),
      deputyOf: new Map(),
    };
    const step = resolveChain(category.approvalChain, chain).find(
      (s) => s.index === ticket.currentStep,
    );
    const resource = hrTicketPolicyResource(tenantId, ticket, category);
    const approvers = (step?.approverIds ?? []).filter((id) => {
      const member = actors.find((m) => m.personId === id);
      return (
        member !== undefined &&
        (can(member.actor, "hr.ticket.approveAsManager", resource) ||
          can(member.actor, "hr.ticket.handle", resource))
      );
    });
    return approvers.length > 0 ? approvers : handlers;
  }
  const assignee = ticket.assigneePersonId;
  if (assignee !== null && handlers.includes(assignee)) return [assignee];
  return handlers;
}

async function load(deps: HrNotifyDeps, ticketId: string) {
  const ctx = systemCtx(deps.tenantId);
  const ticket = await deps.repos.hr.getTicket(ctx, ticketId);
  if (ticket === null) return null;
  const category = (await deps.repos.hr.listCategories(ctx)).find(
    (c) => c.id === ticket.categoryId,
  );
  return category === undefined ? null : { ctx, ticket, category };
}

/** A new ticket: the handlers (or the current approvers) are told, the requester gets a receipt. */
export async function notifyHrTicketCreated(deps: HrNotifyDeps, ticketId: string): Promise<void> {
  const loaded = await load(deps, ticketId);
  if (loaded === null) return;
  const { ctx, ticket, category } = loaded;
  const job = { ctx, repos: deps.repos, now: deps.now };
  const params = { reference: ticket.reference };
  const actors = await tenantMemberActors(deps.repos, ctx);
  const handlers = await currentHandlers(deps, ctx, ticket, category, actors);

  // A confidential ticket never falls back to the shared "hrHandlers" mailbox.
  const recipients: OutboxRecipient[] =
    handlers.length > 0
      ? handlers.map(person)
      : ticket.confidential
        ? []
        : [{ kind: "persona", persona: "hrHandlers" }];
  if (recipients.length > 0) {
    await notify(job, {
      kind: "hrTicketUpdate",
      recipients,
      template: "hr.ticketCreated",
      params,
      link: hrTicketLink(ticket),
      dedupeKey: `hr-ticket-created:${ticket.id}`,
    });
  }
  if (ticket.requesterPersonId !== null) {
    await notify(job, {
      kind: "hrTicketUpdate",
      recipients: [person(ticket.requesterPersonId)],
      template: "hr.ticketReceived",
      params,
      link: `/munkater/hr/${ticket.id}`,
      dedupeKey: `hr-ticket-received:${ticket.id}`,
    });
  }
}

/**
 * A ticket changed (status, step) or a handler replied (`reply`: only a visible, non-internal
 * message). The requester is told (folded into one message within 10 minutes); when the ticket now
 * waits for an approval step, that step's approvers are told once per step.
 */
export async function notifyHrTicketChanged(
  deps: HrNotifyDeps,
  ticketId: string,
  options: { reply?: { internal: boolean; authorPersonId: string | null } } = {},
): Promise<void> {
  const loaded = await load(deps, ticketId);
  if (loaded === null) return;
  const { ctx, ticket, category } = loaded;
  const job = { ctx, repos: deps.repos, now: deps.now };
  const params = { reference: ticket.reference };
  const reply = options.reply;

  const toRequester =
    ticket.requesterPersonId !== null &&
    (reply === undefined || (!reply.internal && reply.authorPersonId !== ticket.requesterPersonId));
  if (toRequester && ticket.requesterPersonId !== null) {
    await notify(job, {
      kind: "hrTicketUpdate",
      recipients: [person(ticket.requesterPersonId)],
      template: "hr.ticketUpdated",
      params,
      link: `/munkater/hr/${ticket.id}`,
      batchKey: `hr-ticket-updated:${ticket.id}`,
    });
  }

  if (reply === undefined && ticket.status === "jovahagyasra_var") {
    const actors = await tenantMemberActors(deps.repos, ctx);
    const approvers = await currentHandlers(deps, ctx, ticket, category, actors);
    if (approvers.length > 0) {
      await notify(job, {
        kind: "hrTicketUpdate",
        recipients: approvers.map(person),
        template: "hr.ticketCreated",
        params,
        link: hrTicketLink(ticket),
        dedupeKey: `hr-ticket-approval:${ticket.id}:${ticket.currentStep}`,
      });
    }
  }
}
