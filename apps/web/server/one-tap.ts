/**
 * Answering a duty request from an emailed link without signing in (D-67 AC2, SDD §24.4).
 *
 * `inspectOneTap` only reads (the page a link opens, safe for link prefetchers); `answerOneTap`
 * changes state and is called by the confirm button (POST). A link is accepted when its signature
 * and 14-day expiry hold (`lib/worship/one-tap-token.ts`), its single-use marker is free
 * (`jobMarkers`, only a hash of the signature is stored) and the assignment is still `requested`.
 * The answer is recorded through the assignments contract as the assigned person; a decline tells
 * the team's leaders (no name, no reason in the message — the optional reason stays on the row).
 *
 * Tenant context comes from the token (no session). The reason is length-limited by the contract.
 */
import {
  SYSTEM_USER_ID,
  isContractError,
  type Assignment,
  type Ctx,
  type Repositories,
} from "@churchy/contracts";
import {
  oneTapMarkerKey,
  oneTapSecret,
  verifyOneTapToken,
  type OneTapAction,
} from "@/lib/worship/one-tap-token";
import { notifyAssignmentDeclined } from "@/server/rota-notify";

export type OneTapProblem = "invalid" | "expired" | "used" | "unavailable";

export type OneTapPreview = {
  status: "ready";
  action: OneTapAction;
  startsAt: string;
  teamName: string | null;
  positionName: string | null;
};

export type OneTapInspection = OneTapPreview | { status: OneTapProblem };
export type OneTapAnswer =
  { status: "done"; action: OneTapAction } | { status: OneTapProblem | "failed" };

/** Tenant context acting as the assigned person (a person without a login acts as the system user). */
async function personCtx(
  repos: Repositories,
  tenantId: string,
  assignment: Assignment,
): Promise<Ctx | null> {
  const system: Ctx = { tenantId, actor: { userId: SYSTEM_USER_ID, personId: null } };
  const person = await repos.people.get(system, assignment.personId);
  if (person === null || !person.active) return null;
  return {
    tenantId,
    actor: { userId: person.userId ?? SYSTEM_USER_ID, personId: person.id },
  };
}

async function open(
  repos: Repositories,
  token: string,
  now: Date,
): Promise<
  | { ok: true; action: OneTapAction; ctx: Ctx; assignment: Assignment }
  | { ok: false; status: OneTapProblem }
> {
  const secret = oneTapSecret();
  if (secret === null) return { ok: false, status: "unavailable" };
  const verdict = verifyOneTapToken({ token, secret, now });
  if (!verdict.ok) {
    return { ok: false, status: verdict.reason === "expired" ? "expired" : "invalid" };
  }
  const system: Ctx = {
    tenantId: verdict.tenantId,
    actor: { userId: SYSTEM_USER_ID, personId: null },
  };
  let assignment: Assignment | null;
  try {
    assignment = await repos.assignments.get(system, verdict.assignmentId);
  } catch {
    return { ok: false, status: "invalid" };
  }
  if (assignment === null || assignment.tenantId !== verdict.tenantId) {
    return { ok: false, status: "invalid" };
  }
  if (assignment.status !== "requested") return { ok: false, status: "used" };
  const ctx = await personCtx(repos, verdict.tenantId, assignment);
  if (ctx === null) return { ok: false, status: "invalid" };
  return { ok: true, action: verdict.action, ctx, assignment };
}

/** What the link is for, without changing anything. */
export async function inspectOneTap(
  repos: Repositories,
  token: string,
  now: Date,
): Promise<OneTapInspection> {
  const opened = await open(repos, token, now);
  if (!opened.ok) return { status: opened.status };
  const { ctx, assignment } = opened;
  const [team, positions] = await Promise.all([
    repos.teams.get(ctx, assignment.teamId),
    repos.teams.listPositions(ctx, assignment.teamId),
  ]);
  return {
    status: "ready",
    action: opened.action,
    startsAt: assignment.startsAt,
    teamName: team?.name ?? null,
    positionName: positions.find((p) => p.id === assignment.positionId)?.name ?? null,
  };
}

/** Records the answer the link stands for. At most once per link. */
export async function answerOneTap(
  repos: Repositories,
  token: string,
  now: Date,
  reason: string | null,
): Promise<OneTapAnswer> {
  const opened = await open(repos, token, now);
  if (!opened.ok) return { status: opened.status };
  const { ctx, assignment, action } = opened;

  // Single use: the first request to claim the marker wins; a replay, a double click or a second
  // tab finds it taken.
  if (!(await repos.jobMarkers.claim(ctx, oneTapMarkerKey(token)))) return { status: "used" };
  try {
    const accept = action === "accept";
    const answered = await repos.assignments.respond(ctx, assignment.id, {
      accept,
      declineReason: accept ? null : reason,
    });
    if (!accept) {
      await notifyAssignmentDeclined({ ctx, repos, now }, answered);
    }
    return { status: "done", action };
  } catch (error) {
    // CONFLICT: answered in the meantime (app or another link). Anything else: nothing recorded.
    return { status: isContractError(error, "CONFLICT") ? "used" : "failed" };
  }
}
