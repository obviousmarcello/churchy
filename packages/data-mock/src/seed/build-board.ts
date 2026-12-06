/** Demo notice board (*Belső hírek*, D-80): posts, their audiences and read receipts. */
import type { BoardPost, BoardReceipt } from "@churchy/contracts";
import { resolveBoardRecipients } from "@churchy/contracts";
import type { Build } from "./context";
import { doc, p, ul } from "./rich";
import { BOARD_SPECS } from "./specs/board";

export function buildBoard(b: Build): void {
  const { spec, c, ds, tid, k } = b;
  const specs = BOARD_SPECS[spec.key] ?? [];
  if (specs.length === 0) return;

  // Who each post reaches: people with a workspace login, and the members of the teams.
  const userRoles = new Map(
    ds.memberships
      .filter((m) => m.tenantId === tid && m.active && m.wsRoles.length > 0)
      .map((m) => [m.userId, m.wsRoles] as const),
  );
  const source = {
    members: ds.people.flatMap((person) => {
      const roles = person.userId === null ? undefined : userRoles.get(person.userId);
      return person.tenantId === tid && person.active && roles
        ? [{ personId: person.id, wsRoles: roles }]
        : [];
    }),
    teamMembers: ds.teamMembers
      .filter((m) => m.tenantId === tid)
      .map((m) => ({ teamId: m.teamId, personId: m.personId })),
  };
  const volunteer = b.personaPerson.get("onkentes");

  specs.forEach((s, n) => {
    const teamIds = (s.audience.teams ?? []).map((key) => b.teamId.get(key) as string);
    const audience = {
      everyone: s.audience.everyone ?? false,
      roles: s.audience.roles ?? [],
      teamIds,
    };
    const leaderKey =
      s.by === "teamLeader"
        ? spec.teams.find((t) => t.key === (s.audience.teams ?? [])[0])?.leader
        : undefined;
    const author =
      s.by === "teamLeader"
        ? (b.personId.get(leaderKey ?? "") ?? null)
        : (b.personaPerson.get(s.by) ?? null);

    const live = s.status !== "draft";
    const publishedAt = live ? c.ago(s.daysAgo ?? 1, "08:30") : null;
    const id = `board-${k}-${n + 1}`;
    const post: BoardPost = {
      id,
      tenantId: tid,
      title: s.title,
      body: doc(...s.paragraphs.map(p), ...(s.bullets ? [ul(s.bullets)] : [])),
      audience,
      requiresConfirmation: s.confirm ?? false,
      status: s.status,
      authorPersonId: author,
      publishedAt,
      archivedAt:
        s.status === "archived" ? c.ago(Math.max(1, (s.daysAgo ?? 30) - 25), "09:00") : null,
      createdAt: c.ago((s.daysAgo ?? 1) + 1, "16:00"),
      updatedAt: publishedAt ?? c.ago(1, "11:00"),
    };
    ds.boardPosts.push(post);
    if (!live) return;

    // Receipts: a deterministic share of the recipients (never the demo volunteer, so the
    // volunteer sees an unread post and the report is not at 100 %).
    const recipients = resolveBoardRecipients(audience, source).filter((pid) => pid !== volunteer);
    const readCount = Math.round(recipients.length * (s.read ?? 0.5));
    recipients.slice(0, readCount).forEach((personId, i) => {
      const readAt = c.ago(
        Math.max(0, (s.daysAgo ?? 1) - (i % 2)),
        i % 3 === 0 ? "10:15" : "18:40",
      );
      const receipt: BoardReceipt = {
        tenantId: tid,
        postId: id,
        personId,
        readAt,
        confirmedAt: post.requiresConfirmation && i % 4 !== 3 ? readAt : null,
      };
      ds.boardReceipts.push(receipt);
    });
  });
}
