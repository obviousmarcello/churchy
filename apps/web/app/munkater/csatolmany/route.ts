import { NextResponse } from "next/server";
import { moduleOnFor } from "@/server/modules";
import { withPolicyRoute, type PolicyScope } from "@/server/policy";
import { getRequestRepositories } from "@/server/repositories";
import { getRequestContext } from "@/server/session";
import { storeAttachment } from "@/server/attachment-upload";

// Upload of a plan or plan item attachment (D-65 AC1, AC2): multipart form with `planId`, optional
// `itemId`, `label`, `part`, `key`, `rights` (checkbox, required), and a `file` or a `url`.
// The answer is JSON `{ status }` (see `UploadOutcome`); never cached, never indexed.
//
// Vercel Functions accept 4.5 MB bodies; a deployment there needs the signed-upload variant of the
// music module for larger files (not built, see the D-65 report).

async function forPlanEdit(_scope: PolicyScope, _request: Request) {
  const { tenantId } = await getRequestContext();
  return tenantId === undefined || !(await moduleOnFor("ws.worship"))
    ? null
    : { tenantId, teamId: null };
}

const text = (form: FormData, name: string): string => {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
};

export const POST = withPolicyRoute(
  "servicePlan.edit",
  forPlanEdit,
  async (scope, request: Request) => {
    const form = await request.formData().catch(() => null);
    if (form === null) return respond({ status: "invalid" });
    const file = form.get("file");
    const url = text(form, "url").trim();
    const repos = await getRequestRepositories();
    const outcome = await storeAttachment(repos, scope.ctx, {
      tenantId: scope.resource.tenantId,
      planId: text(form, "planId"),
      itemId: text(form, "itemId") || null,
      label: text(form, "label"),
      part: text(form, "part") || null,
      key: text(form, "key") || null,
      rightsConfirmed: form.get("rights") === "on",
      url: url === "" ? null : url,
      file: file instanceof File && file.size > 0 ? file : null,
    });
    return respond(outcome);
  },
  { conceal: true },
);

function respond(body: { status: string }): NextResponse {
  return NextResponse.json(body, {
    status: body.status === "ok" ? 200 : 422,
    headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" },
  });
}
