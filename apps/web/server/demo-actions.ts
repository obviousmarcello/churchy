"use server";

import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { termsForSiteConfig } from "@/i18n/terms";
import { DemoPersonaKeySchema, contextOf, selectContext, selectPersona } from "@/lib/demo/personas";
import { SITE_BASE_HEADER, demoSiteBase, siteHref } from "@/lib/site-base";
import { TERM_ROUTE_HEADER, isTermRouteKey, termRoutePath } from "@/lib/term-routes";
import { resetDemoSession } from "@/server/data-adapters";
import { runDueWorkspaceJobs } from "@/server/jobs/workspace/demo";
import { getDemoState, saveDemoSelection, type DemoState } from "@/server/demo";
import { repositoriesForDemo } from "@/server/repositories";
import { demoAction } from "@/server/policy";
import { requestContextFrom } from "@/server/session";
import { resolveSiteConfig } from "@/server/site-config";

/**
 * Demo switcher actions (D-92). Every input is validated with Zod against the known personas and
 * contexts; outside demo mode the actions do not exist (404). They change only the visitor's own
 * demo store and cookies, so they are `demoAction()` exemptions of the policy wrapper (D-05).
 */

async function requireDemo(): Promise<DemoState> {
  const demo = await getDemoState();
  if (demo === null) notFound();
  return demo;
}

/** Switches the demo persona (form field `persona`). */
export const switchPersona = demoAction(async (formData: FormData): Promise<void> => {
  const demo = await requireDemo();
  const persona = DemoPersonaKeySchema.safeParse(formData.get("persona"));
  if (!persona.success) return;
  const selection = selectPersona(demo.directory, demo.selection, persona.data);
  await saveDemoSelection(selection);
  revalidatePath("/", "layout");
  // A church's demo site shows the church in its URL: a diocesan persona goes to the portal.
  const siteBase = (await headers()).get(SITE_BASE_HEADER);
  if (siteBase && contextOf(demo.directory, selection.contextId).kind === "org") {
    redirect("/egyhazmegye");
  }
});

/** Switches between the demo churches and the diocese (form field `context`). */
export const switchContext = demoAction(async (formData: FormData): Promise<void> => {
  const demo = await requireDemo();
  const ids = demo.directory.contexts.map((c) => c.id) as [string, ...string[]];
  const contextId = z.enum(ids).safeParse(formData.get("context"));
  if (!contextId.success) return;
  const selection = selectContext(demo.directory, demo.selection, contextId.data);
  await saveDemoSelection(selection);
  revalidatePath("/", "layout");
  const requestHeaders = await headers();
  const siteBase = requestHeaders.get(SITE_BASE_HEADER);
  const termRoute = requestHeaders.get(TERM_ROUTE_HEADER);
  const next = { ...demo, selection };
  const target = contextOf(demo.directory, selection.contextId);
  if (siteBase !== null && siteBase !== "") {
    // On a church's own demo site (`/demo/<slug>`) the church is in the URL: follow the switch to
    // the other church's site (the same page when it is a term route), or to the diocese portal.
    if (target.kind === "org" || target.slug === undefined) redirect("/egyhazmegye");
    const base = demoSiteBase(target.slug);
    if (isTermRouteKey(termRoute)) {
      const config = await resolveSiteConfig(repositoriesForDemo(next), requestContextFrom(next));
      redirect(siteHref(base, termRoutePath(termsForSiteConfig(config), termRoute)));
    }
    redirect(base);
  }
  // On a term route (`/miserend`) the old church's slug is a 404 for the new one: go to the new
  // church's slug for the same page (`/istentiszteleti-rend`); the diocese has no public site.
  if (isTermRouteKey(termRoute)) {
    const config = await resolveSiteConfig(repositoriesForDemo(next), requestContextFrom(next));
    redirect(config.tenantId === null ? "/" : termRoutePath(termsForSiteConfig(config), termRoute));
  }
});

export interface ResetResult {
  readonly status: "idle" | "done" | "failed";
  /** Changes on every successful reset, so the status message is announced again. */
  readonly count: number;
}

/** *Visszaállítás*: restores the visitor's demo data to the seed (any persona may do this). */
export const resetDemo = demoAction(async (previous: ResetResult): Promise<ResetResult> => {
  const demo = await requireDemo();
  if (demo.sessionId === null) return { status: "failed", count: previous.count };
  resetDemoSession(demo.sessionId);
  revalidatePath("/", "layout");
  return { status: "done", count: previous.count + 1 };
});

export interface RunJobsResult {
  readonly status: "idle" | "done" | "failed";
  /** Changes on every press, so the status message is announced again. */
  readonly count: number;
  /** Items the jobs processed in the last run. */
  readonly done: number;
}

/**
 * *Esedékes feladatok futtatása*: runs every workspace job once against the visitor's demo store
 * at the demo clock (the background worker is off in demo mode). Any persona may do this; it only
 * touches the visitor's own store.
 */
export const runDueJobs = demoAction(async (previous: RunJobsResult): Promise<RunJobsResult> => {
  const demo = await requireDemo();
  if (demo.sessionId === null) return { status: "failed", count: previous.count, done: 0 };
  try {
    const run = await runDueWorkspaceJobs(demo.sessionId, demo.nowOverride ?? undefined);
    revalidatePath("/", "layout");
    return {
      status: run.failed > 0 ? "failed" : "done",
      count: previous.count + 1,
      done: run.done,
    };
  } catch {
    return { status: "failed", count: previous.count, done: 0 };
  }
});
