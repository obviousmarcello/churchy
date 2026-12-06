import {
  resolveBoardRecipients,
  type BoardPost,
  type BoardReceipt,
  type Team,
} from "@churchy/contracts";
import { formatPersonName } from "@churchy/hu";
import { can } from "@churchy/policy";
import { readReport, readState, type ReadReport, type ReadState } from "@/lib/board/report";
import type { WorkspaceEnv } from "@/server/workspace";

/**
 * Loaders of the internal notice board (*Belső hírek*, FR-508, D-80). The repository stores
 * tenant-wide; who may read or manage a post is decided here by `can("board.view" | "board.manage")`
 * (a DB adapter additionally enforces the audience in RLS).
 */

/** Policy resource of a post. */
export function postResource(tenantId: string, post: BoardPost) {
  return { tenantId, audience: post.audience, authorPersonId: post.authorPersonId };
}

export interface BoardListItem {
  readonly post: BoardPost;
  readonly authorName: string;
  readonly state: ReadState;
  /** Managers only: how far the read report is. */
  readonly percent: number | null;
}

export interface BoardOverview {
  readonly published: readonly BoardListItem[];
  readonly drafts: readonly BoardListItem[];
  readonly archived: readonly BoardListItem[];
  readonly unread: number;
  /** Whether the actor may write posts at all (shows the *Új hír* button). */
  readonly canWrite: boolean;
}

/** The people table as a name lookup. */
async function nameLookup(env: WorkspaceEnv): Promise<(personId: string | null) => string> {
  const people = await env.repos.people.list(env.ctx, {});
  const names = new Map(
    people.map((p) => [
      p.id,
      formatPersonName({ familyName: p.familyName, givenName: p.givenName }),
    ]),
  );
  return (personId) => (personId === null ? "" : (names.get(personId) ?? ""));
}

/** People the post is addressed to (workspace members and team members, see `resolveBoardRecipients`). */
export async function boardRecipients(env: WorkspaceEnv, post: BoardPost): Promise<string[]> {
  const { repos, ctx } = env;
  const [members, people, teamMembers] = await Promise.all([
    repos.members.list(ctx),
    repos.people.list(ctx, { active: true }),
    repos.teams.listMembers(ctx, {}),
  ]);
  const rolesByUser = new Map(
    members.filter((m) => m.active && m.wsRoles.length > 0).map((m) => [m.userId, m.wsRoles]),
  );
  return resolveBoardRecipients(post.audience, {
    members: people.flatMap((p) => {
      const roles = p.userId === null ? undefined : rolesByUser.get(p.userId);
      return roles ? [{ personId: p.id, wsRoles: roles }] : [];
    }),
    teamMembers: teamMembers.map((m) => ({ teamId: m.teamId, personId: m.personId })),
  });
}

const teamAudience = (team: Team) => ({ everyone: false, roles: [], teamIds: [team.id] });

/** What the actor sees on the board: published posts addressed to them, drafts only for managers. */
export async function loadBoard(env: WorkspaceEnv): Promise<BoardOverview> {
  const { repos, ctx, actor, tenantId, me } = env;
  const [posts, mine, name, teams] = await Promise.all([
    repos.board.list(ctx),
    me?.personId ? repos.board.listReceipts(ctx, { personId: me.personId }) : Promise.resolve([]),
    nameLookup(env),
    repos.teams.list(ctx),
  ]);
  const receipts = new Map<string, BoardReceipt>(mine.map((r) => [r.postId, r]));
  const visible = posts.filter((p) => {
    const resource = postResource(tenantId, p);
    if (!can(actor, "board.view", resource)) return false;
    return p.status === "draft" ? can(actor, "board.manage", resource) : true;
  });

  const percents = new Map<string, number>();
  for (const p of visible) {
    if (p.status === "draft" || !can(actor, "board.manage", postResource(tenantId, p))) continue;
    const [recipients, all] = await Promise.all([
      boardRecipients(env, p),
      repos.board.listReceipts(ctx, { postId: p.id }),
    ]);
    percents.set(p.id, readReport(recipients, all, p.requiresConfirmation).percent);
  }

  const items = visible.map((post): BoardListItem => ({
    post,
    authorName: name(post.authorPersonId),
    state: readState(post, receipts.get(post.id)),
    percent: percents.get(post.id) ?? null,
  }));
  const published = items.filter((i) => i.post.status === "published");
  return {
    published,
    drafts: items.filter((i) => i.post.status === "draft"),
    archived: items.filter((i) => i.post.status === "archived"),
    unread: published.filter((i) => i.state !== "done").length,
    // Leaders write for everybody, team leaders for the teams they lead.
    canWrite: [{ everyone: true, roles: [], teamIds: [] }, ...teams.map(teamAudience)].some(
      (audience) =>
        can(actor, "board.manage", { tenantId, audience, authorPersonId: me?.personId ?? null }),
    ),
  };
}

export interface BoardReportRow {
  readonly personId: string;
  readonly name: string;
  readonly readAt: string | null;
  readonly confirmedAt: string | null;
}

export interface BoardDetail {
  readonly post: BoardPost;
  readonly authorName: string;
  readonly teams: readonly Team[];
  readonly receipt: BoardReceipt | undefined;
  readonly state: ReadState;
  readonly manage: boolean;
  readonly report: ReadReport | null;
  readonly reportRows: readonly BoardReportRow[];
}

/** One post for the actor, or `null` when it does not exist or is not for them (404). */
export async function loadBoardPost(env: WorkspaceEnv, id: string): Promise<BoardDetail | null> {
  const { repos, ctx, actor, tenantId, me } = env;
  const post = await repos.board.get(ctx, id);
  if (post === null) return null;
  const resource = postResource(tenantId, post);
  const manage = can(actor, "board.manage", resource);
  if (!can(actor, "board.view", resource)) return null;
  if (post.status === "draft" && !manage) return null;

  const [name, teams, mine] = await Promise.all([
    nameLookup(env),
    repos.teams.list(ctx),
    me?.personId ? repos.board.listReceipts(ctx, { postId: id, personId: me.personId }) : [],
  ]);
  const receipt = mine[0];
  let report: ReadReport | null = null;
  let reportRows: BoardReportRow[] = [];
  if (manage && post.status !== "draft") {
    const [recipients, receipts] = await Promise.all([
      boardRecipients(env, post),
      repos.board.listReceipts(ctx, { postId: id }),
    ]);
    report = readReport(recipients, receipts, post.requiresConfirmation);
    const byPerson = new Map(receipts.map((r) => [r.personId, r]));
    reportRows = recipients
      .map((personId) => ({
        personId,
        name: name(personId),
        readAt: byPerson.get(personId)?.readAt ?? null,
        confirmedAt: byPerson.get(personId)?.confirmedAt ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "hu"));
  }
  return {
    post,
    authorName: name(post.authorPersonId),
    teams,
    receipt,
    state: readState(post, receipt),
    manage,
    report,
    reportRows,
  };
}
