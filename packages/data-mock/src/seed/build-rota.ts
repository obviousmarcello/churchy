/**
 * Demo of the generic duty rota (*Szolgálati beosztás*, FR-812, D-67): planless assignments
 * (`planId: null`) of the non-music rota teams on the services of the materialized window.
 * Services whose plan already carries assignments of a team keep them (see `buildPlans`).
 */
import type { Assignment } from "@churchy/contracts";
import { addDays } from "@churchy/hu";
import type { Build } from "./context";

export function buildRota(b: Build): void {
  const { spec, c, ds, tid, k } = b;
  const teams = spec.teams.filter((t) => t.rota === true && t.kind !== "music");

  const seen = new Set<string>();
  const services = [...b.serviceByRuleDate.values()]
    .filter((s) => {
      if (s.status !== "scheduled" || seen.has(s.occurrenceId)) return false;
      seen.add(s.occurrenceId);
      const date = c.dateOf(s.startsAt);
      return date >= addDays(c.today, -14) && date <= addDays(c.today, 42);
    })
    .sort((x, y) => Date.parse(x.startsAt) - Date.parse(y.startsAt));

  const away = ds.absences.filter(
    (a) => a.tenantId === tid && (a.status === "approved" || a.status === "requested"),
  );
  let serial = ds.assignments.filter((a) => a.tenantId === tid).length;

  for (const team of teams) {
    const teamId = b.teamId.get(team.key) as string;
    const leader = ds.teamMembers.find((m) => m.teamId === teamId && m.isLeader);
    services.forEach((svc, si) => {
      if (ds.assignments.some((a) => a.teamId === teamId && a.occurrenceId === svc.occurrenceId)) {
        return;
      }
      const date = c.dateOf(svc.startsAt);
      const past = date < c.today;
      const busy = new Set<string>();
      for (const pos of team.positions) {
        const positionId = b.positionId.get(`${team.key}|${pos.name}`) as string;
        const candidates = ds.teamMembers.filter(
          (m) =>
            m.teamId === teamId &&
            m.positionIds.includes(positionId) &&
            !away.some(
              (a) => a.personId === m.personId && a.startDate <= date && a.endDate >= date,
            ),
        );
        const count = Math.max(0, Math.min(pos.min, candidates.length));
        for (let j = 0; j < count; j++) {
          // Rotate through the members, never the same person twice in one service.
          const pick = Array.from({ length: candidates.length }, (_, i) => {
            return candidates[(si * count + j + i) % candidates.length]!;
          }).find((m) => !busy.has(m.personId));
          if (!pick) continue;
          busy.add(pick.personId);
          serial++;
          const slot = (serial + si) % 9;
          const status: Assignment["status"] = past
            ? "accepted"
            : slot === 0
              ? "requested"
              : slot === 4
                ? "declined"
                : slot === 5
                  ? "swap_requested"
                  : slot === 7
                    ? "requested"
                    : "accepted";
          const swapWith = candidates.find((m) => m.personId !== pick.personId);
          ds.assignments.push({
            id: `asg-${k}-${serial}`,
            tenantId: tid,
            occurrenceId: svc.occurrenceId,
            eventId: null,
            planId: null,
            teamId,
            positionId,
            personId: pick.personId,
            startsAt: svc.startsAt,
            endsAt: svc.endsAt,
            status,
            requestedByPersonId: leader?.personId ?? null,
            respondedAt:
              status === "requested" ? null : c.at(addDays(date, past ? -6 : -1), "19:00"),
            declineReason: status === "declined" ? "Családi okból sajnos nem tudok jönni." : null,
            swapWithPersonId: status === "swap_requested" ? (swapWith?.personId ?? null) : null,
            createdAt: c.at(addDays(date, -14), "10:00"),
          });
        }
      }
    });
  }
}
