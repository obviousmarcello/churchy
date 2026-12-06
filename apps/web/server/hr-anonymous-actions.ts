"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getT } from "@/i18n/server";
import type { FormState } from "@/lib/admin/content-form";
import { createRateLimiter, type RateLimiter } from "@/lib/requests/rate-limit";
import { getRequestNow } from "@/server/clock";
import {
  ANONYMOUS_THREAD_COOKIE,
  ANONYMOUS_THREAD_MINUTES,
  packCredentials,
  unpackCredentials,
} from "@/server/hr-anonymous";
import { moduleOnFor, tenantIfModule } from "@/server/modules";
import { withPolicy } from "@/server/policy";
import { getRequestDemoSessionId, getRequestRepositories } from "@/server/repositories";

/**
 * The follow-up of an anonymous ticket by its one-time access code (D-74 AC3, SDD §25.4). The
 * code is the only credential: the ticket stores no requester, so these actions need no more of
 * the actor than a workspace role (`directory.open`); a missing module is a 404. Phase A runs
 * inside the workspace session; the BE part serves the same lookup without any sign-in, behind
 * the platform's rate limit (flagged for the security review).
 *
 * A wrong code and an unknown reference give the same answer, and a few failures lock the lookup
 * for a while.
 */

const CONCEAL = { conceal: true } as const;
const THREAD_PATH = "/munkater/hr/nevtelen";
const ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

const g = globalThis as { __churchyHrAnonLimiter?: RateLimiter };
const limiter = (): RateLimiter =>
  (g.__churchyHrAnonLimiter ??= createRateLimiter(ATTEMPTS, WINDOW_MS));

async function limiterKey(tenantId: string | undefined): Promise<string> {
  return `${tenantId ?? ""}|${(await getRequestDemoSessionId()) ?? "local"}`;
}

/** Whether the thread of `reference` is reachable: a confidential one needs its module on. */
const reachable = async (confidential: boolean): Promise<boolean> =>
  !confidential || (await moduleOnFor("ws.hr.confidential"));

/** *Kód megadása*: checks reference and code, then keeps them in a cookie for the thread page. */
export const openAnonymousThread = withPolicy(
  "directory.open",
  tenantIfModule("ws.hr"),
  async (scope, _previous: FormState, form: FormData): Promise<FormState | undefined> => {
    const t = await getT("munkater.hr.anonymous");
    const reference = String(form.get("reference") ?? "")
      .trim()
      .toUpperCase();
    const code = String(form.get("code") ?? "").trim();
    const key = await limiterKey(scope.context.tenantId);
    const now = (await getRequestNow()).getTime();
    if (limiter().remaining(key, now) === 0) {
      return { status: "invalid", errors: { code: t("locked") }, values: { reference } };
    }
    const repos = await getRequestRepositories();
    const view =
      reference === "" || code === ""
        ? null
        : await repos.hr.openWithAnonymousCode(scope.ctx, reference, code);
    if (view === null || !(await reachable(view.confidential))) {
      limiter().take(key, now);
      return { status: "invalid", errors: { code: t("notFound") }, values: { reference } };
    }
    (await cookies()).set(ANONYMOUS_THREAD_COOKIE, packCredentials(reference, code), {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env["NODE_ENV"] === "production",
      path: THREAD_PATH,
      maxAge: ANONYMOUS_THREAD_MINUTES * 60,
    });
    redirect(`${THREAD_PATH}/szal`);
  },
  CONCEAL,
);

/** A reply of the code holder, stored without any author. */
export const replyAnonymousThread = withPolicy(
  "directory.open",
  tenantIfModule("ws.hr"),
  async (scope, _previous: FormState, form: FormData): Promise<FormState | undefined> => {
    const t = await getT("munkater.hr.errors");
    const credentials = unpackCredentials((await cookies()).get(ANONYMOUS_THREAD_COOKIE)?.value);
    if (credentials === null) redirect(THREAD_PATH);
    const body = String(form.get("body") ?? "").trim();
    if (body === "")
      return { status: "invalid", errors: { body: t("required") }, values: { body } };
    const repos = await getRequestRepositories();
    const view = await repos.hr.openWithAnonymousCode(
      scope.ctx,
      credentials.reference,
      credentials.code,
    );
    if (view === null || view.handedOver || !(await reachable(view.confidential))) {
      return { status: "denied" };
    }
    await repos.hr.replyWithAnonymousCode(scope.ctx, credentials.reference, credentials.code, body);
    redirect(`${THREAD_PATH}/szal`);
  },
  CONCEAL,
);

/** *Kilépés*: forget the code in this browser. */
export const closeAnonymousThread = withPolicy(
  "directory.open",
  tenantIfModule("ws.hr"),
  async (): Promise<void> => {
    (await cookies()).delete({ name: ANONYMOUS_THREAD_COOKIE, path: THREAD_PATH });
    redirect(THREAD_PATH);
  },
  CONCEAL,
);
