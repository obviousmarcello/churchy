"use server";

import { revalidatePath } from "next/cache";
import { isContractError } from "@churchy/contracts";
import type { FormState } from "@/lib/admin/content-form";
import { audienceFromForm } from "@/lib/board/form";
import { postResource } from "@/server/board";
import { saveBoardPost } from "@/server/board-save";
import { withModule } from "@/server/modules";
import { withPolicy, type PolicyScope } from "@/server/policy";
import { getRequestRepositories } from "@/server/repositories";
import { getRequestContext } from "@/server/session";

/**
 * Mutations of the internal notice board (*Belső hírek*, FR-508, D-80). Each one goes through
 * `withPolicy()` and the `ws.board` module gate. Writing needs `board.manage` for the post's
 * audience (leaders: any; team leaders: only their own teams); reading and confirming a post
 * needs `board.view` for it.
 */

export type BoardOutcome = "ok" | "invalid" | "notFound";

const BOARD = "ws.board";

async function guarded(run: () => Promise<void>): Promise<BoardOutcome> {
  try {
    await run();
    return "ok";
  } catch (error) {
    if (isContractError(error, "NOT_FOUND")) return "notFound";
    if (isContractError(error)) return "invalid";
    throw error;
  }
}

/** The post a save would write: the audience of the form, authored by the actor. */
async function submitted(scope: PolicyScope, form: FormData) {
  const { tenantId } = await getRequestContext();
  if (tenantId === undefined) return null;
  const repos = await getRequestRepositories();
  const teams = await repos.teams.list(scope.ctx);
  return {
    tenantId,
    audience: audienceFromForm(
      form,
      teams.map((t) => t.id),
    ),
    authorPersonId: scope.ctx.actor.personId,
  };
}

/** The stored post as the policy resource; `null` when it is not there. */
async function stored(scope: PolicyScope, id: string) {
  const { tenantId } = await getRequestContext();
  if (tenantId === undefined) return null;
  const post = await (await getRequestRepositories()).board.get(scope.ctx, id);
  return post === null ? null : postResource(tenantId, post);
}

export const createBoardPost = withPolicy(
  "board.manage",
  withModule(BOARD, (scope, _previous: FormState, form: FormData) => submitted(scope, form)),
  (scope, _previous: FormState, form: FormData) => saveBoardPost(scope, null, form),
);

/** Editing keeps the post's own audience as the resource (the save also checks the new one). */
export const updateBoardPost = withPolicy(
  "board.manage",
  withModule(BOARD, (scope, id: string, _previous: FormState, _form: FormData) =>
    stored(scope, id),
  ),
  (scope, id: string, _previous: FormState, form: FormData) => saveBoardPost(scope, id, form),
);

const forPost = withModule(BOARD, (scope: PolicyScope, id: string, ..._rest: unknown[]) =>
  stored(scope, id),
);

export const publishBoardPost = withPolicy(
  "board.manage",
  forPost,
  async (scope, id: string): Promise<BoardOutcome> => {
    const repos = await getRequestRepositories();
    const result = await guarded(async () => {
      await repos.board.publish(scope.ctx, id);
    });
    if (result === "ok") revalidatePath("/munkater/hirek", "layout");
    return result;
  },
);

export const archiveBoardPost = withPolicy(
  "board.manage",
  forPost,
  async (scope, id: string): Promise<BoardOutcome> => {
    const repos = await getRequestRepositories();
    const result = await guarded(async () => {
      await repos.board.archive(scope.ctx, id);
    });
    if (result === "ok") revalidatePath("/munkater/hirek", "layout");
    return result;
  },
);

export const deleteBoardPost = withPolicy(
  "board.manage",
  forPost,
  async (scope, id: string): Promise<BoardOutcome> => {
    const repos = await getRequestRepositories();
    const result = await guarded(async () => {
      await repos.board.delete(scope.ctx, id);
    });
    if (result === "ok") revalidatePath("/munkater/hirek", "layout");
    return result;
  },
);

/** The reader opened the post (`confirm: false`) or pressed *Elolvastam* (`confirm: true`). */
export const markBoardRead = withPolicy(
  "board.view",
  forPost,
  async (scope, id: string, confirm: boolean): Promise<BoardOutcome> => {
    const repos = await getRequestRepositories();
    const result = await guarded(async () => {
      await repos.board.markRead(scope.ctx, id, { confirm });
    });
    // Opening a post changes the unread count in the nav: refresh it only when something is new.
    if (result === "ok" && confirm) revalidatePath("/munkater/hirek", "layout");
    return result;
  },
);
