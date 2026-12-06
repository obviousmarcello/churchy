"use server";

import { z } from "zod";
import { withPolicy, type PolicyScope } from "@/server/policy";
import {
  changeChurchPlan,
  saveChurchModules,
  type ConsoleOutcome,
} from "@/server/platform-console";

/**
 * Server actions of the platform console's per-church screen. Both need `platform.tenant.manage`
 * (platform operators only) and run for the church named by the id, with a context built from that
 * id and the operator (never from the request's own church). Every change is audit-logged by
 * `server/platform-console.ts`. They return the outcome; the form reloads the page with it.
 */

const PLATFORM = { kind: "platform" } as const;
const TenantIdSchema = z.string().min(1).max(100);
const PlanFormSchema = z.object({
  websitePlan: z.string().min(1).max(40),
  workspacePlan: z.string().min(1).max(40),
});

function operatorId(scope: PolicyScope): string {
  return scope.actor.kind === "platform" ? scope.actor.userId : "";
}

/** Saves the church's website plan and Munkatér plan. */
export const saveChurchPlanAction = withPolicy(
  "platform.tenant.manage",
  (_scope: PolicyScope, _tenantId: string, _form: FormData) => PLATFORM,
  async (scope, tenantId: string, form: FormData): Promise<ConsoleOutcome> => {
    const id = TenantIdSchema.safeParse(tenantId);
    const fields = PlanFormSchema.safeParse({
      websitePlan: form.get("websitePlan"),
      workspacePlan: form.get("workspacePlan"),
    });
    if (!id.success || !fields.success) return "notFound";
    return changeChurchPlan(operatorId(scope), id.data, {
      websitePlanKey: fields.data.websitePlan,
      workspacePlanKey: fields.data.workspacePlan,
    });
  },
);

/** Saves the module switches of the church's entitled modules. */
export const saveChurchModulesAction = withPolicy(
  "platform.tenant.manage",
  (_scope: PolicyScope, _tenantId: string, _form: FormData) => PLATFORM,
  async (scope, tenantId: string, form: FormData): Promise<ConsoleOutcome> => {
    const id = TenantIdSchema.safeParse(tenantId);
    if (!id.success) return "notFound";
    return saveChurchModules(operatorId(scope), id.data, form);
  },
);
