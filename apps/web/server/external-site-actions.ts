"use server";

import type { FormState } from "@/lib/admin/content-form";
import { saveExternalSite } from "@/server/external-site";
import { withPolicy, type PolicyScope } from "@/server/policy";
import { getRequestContext } from "@/server/session";

/** The church's own website address: the owner's call, like the domain and the plan. */
export const saveExternalSiteAction = withPolicy(
  "site.domain.manage",
  async (_scope: PolicyScope, _previous: FormState, _form: FormData) => {
    const { tenantId } = await getRequestContext();
    return tenantId === undefined ? null : { tenantId };
  },
  (scope, _previous: FormState, form: FormData) => saveExternalSite(scope, form),
);
