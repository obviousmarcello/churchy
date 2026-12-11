/**
 * HR SLA reminders (D-72 AC2, SDD §25.5). Hourly, for every open ticket whose category has an SLA:
 *
 * - at **75 %** of the SLA (working hours, Hungarian working-day calendar, `@churchy/hr` `slaStatus`)
 *   the person who has to act now gets a reminder (`hr.slaReminder`);
 * - when the SLA has **passed**, the same people get an overdue notice (`hr.slaOverdue`) and so is
 *   the escalation, see below.
 *
 * "The person who has to act now" (`currentHandlers`): the approvers of the current step while the
 * ticket waits for approval, else the assignee, else every handler of the category. Escalation:
 * SDD §25.5 says "assignee and HR lead", but the policy has no *HR lead* role, so the escalation is
 * every other person `can()` lets handle this ticket (the HR-felelős handlers scoped to the
 * category). Nobody is notified who could not open the ticket themselves; in particular a
 * confidential ticket (SDD §25.4) reaches only the `confidentialHandler`s scoped to its category,
 * never *Vezető*, other HR handlers or the shared "hrHandlers" mailbox, and nothing is sent while
 * the *Bizalmas ügyek* module is off (the tickets are then as hidden as everything else).
 *
 * Messages carry the reference number and a link only (`notify()` + `hr.*` templates). Idempotent
 * per ticket, stage (status and approval step) and threshold through `notify()`'s `dedupeKey`:
 * `hr-sla:<ticket id>:<status>-<step>:75|100`. Handed-over and closed tickets are skipped.
 */
import type { HrTicket } from "@churchy/contracts";
import { buildWorkdayCalendar, isOpen, slaStatus, type WorkdayCalendar } from "@churchy/hr";
import { todayInBudapest } from "@churchy/hu";
import { currentHandlers, eligibleHandlers, hrTicketLink } from "../../hr-notify";
import { notify } from "../../notify";
import { tenantMemberActors, type MemberActor } from "../../session";
import { workspaceModuleOn } from "./module-gate";
import type { WorkspaceJob } from "./registry";
import type { JobContext, JobResult } from "./runner";

const QUEUE = "hr-sla";

/** The marker key of one reminder (pure; exported for the tests). */
export const slaDedupeKey = (
  ticket: Pick<HrTicket, "id" | "status" | "currentStep">,
  threshold: 75 | 100,
): string => `${QUEUE}:${ticket.id}:${ticket.status}-${ticket.currentStep}:${threshold}`;

async function workdayCalendar(job: JobContext): Promise<WorkdayCalendar> {
  const year = Number(todayInBudapest(job.now).slice(0, 4));
  const years = await Promise.all(
    [year - 1, year, year + 1].map((y) => job.repos.absences.listWorkdayCalendar(job.ctx, y)),
  );
  return buildWorkdayCalendar(years.flat());
}

async function runHrSla(job: JobContext): Promise<JobResult> {
  const { ctx, repos, now, tenantId } = job;
  if (!(await workspaceModuleOn(job, "ws.hr", false))) return { done: 0 };
  // With the confidential module off those tickets answer 404 for everyone: nothing is sent.
  const confidentialOn = await workspaceModuleOn(job, "ws.hr.confidential", false);

  const categories = (await repos.hr.listCategories(ctx)).filter(
    (c) => c.slaHours !== null && (confidentialOn || !c.confidential),
  );
  if (categories.length === 0) return { done: 0 };
  const byId = new Map(categories.map((c) => [c.id, c]));
  const tickets = (await repos.hr.listTickets(ctx)).filter(
    (t) => byId.has(t.categoryId) && isOpen(t.status) && t.closedAt === null && t.handover === null,
  );
  if (tickets.length === 0) return { done: 0 };

  const calendar = await workdayCalendar(job);
  let actors: MemberActor[] | null = null;
  let done = 0;
  let failed = 0;
  for (const ticket of tickets) {
    const category = byId.get(ticket.categoryId);
    if (category === undefined || category.slaHours === null) continue;
    const sla = slaStatus(
      { createdAt: ticket.createdAt, slaHours: category.slaHours, closedAt: null },
      now,
      calendar,
    );
    if (sla.state !== "reminder" && sla.state !== "overdue") continue;
    const overdue = sla.state === "overdue";
    try {
      actors ??= await tenantMemberActors(repos, ctx);
      const deps = { repos, tenantId, now };
      const handlers = await currentHandlers(deps, ctx, ticket, category, actors);
      const everyone = overdue ? eligibleHandlers(tenantId, ticket, category, actors) : [];
      const ids = [...new Set([...handlers, ...everyone])];
      const recipients =
        ids.length > 0
          ? ids.map((personId) => ({ kind: "person" as const, personId }))
          : ticket.confidential
            ? []
            : [{ kind: "persona" as const, persona: "hrHandlers" as const }];
      if (recipients.length === 0) continue;
      const result = await notify(
        { ctx, repos, now },
        {
          kind: "hrTicketUpdate",
          recipients,
          template: overdue ? "hr.slaOverdue" : "hr.slaReminder",
          params: { reference: ticket.reference },
          link: hrTicketLink(ticket),
          dedupeKey: slaDedupeKey(ticket, overdue ? 100 : 75),
        },
      );
      done += result.sent;
    } catch {
      // One ticket's failure never stops the others; the runner logs counts only (no references).
      failed += 1;
    }
  }
  return { done, failed };
}

export const hrSlaJob: WorkspaceJob = { queue: QUEUE, cron: "0 * * * *", run: runHrSla };
