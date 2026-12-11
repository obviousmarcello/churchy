"use server";

import { revalidatePath } from "next/cache";
import { answerOneTap, type OneTapAnswer } from "@/server/one-tap";
import { getRequestNow } from "@/server/clock";
import { tokenAction } from "@/server/policy";
import { getRequestRepositories } from "@/server/repositories";

/** Longest reason the contract accepts (`Assignment.declineReason`). */
const REASON_MAX = 500;

/**
 * The confirm button of a one-tap link (D-67 AC2). Not a policy action: the person is not signed
 * in and the signed, single-use link is the authorisation (`tokenAction`). The token is the
 * bound first argument; the only other input is the optional decline reason.
 */
export const answerDutyByLink = tokenAction(async function answerDutyByLink(
  token: string,
  _previous: OneTapAnswer | null,
  form: FormData,
): Promise<OneTapAnswer> {
  const raw = form.get("reason");
  const reason = typeof raw === "string" ? raw.trim().slice(0, REASON_MAX) : "";
  const repos = await getRequestRepositories();
  const result = await answerOneTap(repos, token, await getRequestNow(), reason || null);
  if (result.status === "done") revalidatePath("/munkater", "layout");
  return result;
});
