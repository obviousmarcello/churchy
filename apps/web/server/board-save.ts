import { redirect } from "next/navigation";
import { BoardPostInputSchema, audienceIsEmpty, isContractError } from "@churchy/contracts";
import { can } from "@churchy/policy";
import { formValues, repositoryErrors, validate, type FormState } from "@/lib/admin/content-form";
import { normalizeBodyValue, parseDocValue, docFromText, isEmptyDoc } from "@/lib/admin/content";
import { CONFIRM_FIELD, audienceFromForm } from "@/lib/board/form";
import { postResource } from "@/server/board";
import { boardFieldNames } from "@/server/board-fields";
import { getT } from "@/i18n/server";
import { errorMessages } from "@/server/content-save";
import type { PolicyScope } from "@/server/policy";
import { getRequestRepositories } from "@/server/repositories";

/**
 * Saving of the notice-board editor (D-80): form fields → `BoardPostInput` → repository, with
 * Hungarian field errors. Called from the policy-wrapped actions in `board-actions.ts` only.
 * `intent = "publish"` also publishes the draft (and pushes to the audience).
 */

const FIELDS = ["title", "body", "audience", "requiresConfirmation"] as const;

const invalid = (errors: Record<string, string>, values: Record<string, string>): FormState => ({
  status: "invalid",
  errors,
  values,
});

export async function saveBoardPost(
  scope: Pick<PolicyScope, "ctx" | "actor">,
  id: string | null,
  form: FormData,
): Promise<FormState> {
  const repos = await getRequestRepositories();
  const { ctx, actor } = scope;
  const messages = await errorMessages();
  const teams = await repos.teams.list(ctx);
  const values = formValues(form, boardFieldNames(teams));
  values["body"] = normalizeBodyValue(values["body"] ?? "");

  const existing = id === null ? null : await repos.board.get(ctx, id);
  if (id !== null && existing === null) return invalid({ _form: messages.notFound }, values);
  // Whoever edits a post must be allowed to manage the post as it is now, too.
  if (existing !== null && !can(actor, "board.manage", postResource(existing.tenantId, existing))) {
    return { status: "denied" };
  }
  const bodyDoc = parseDocValue(values["body"] ?? "") ?? docFromText(values["body"] ?? "");
  const errors: Record<string, string> = {};
  if ((values["title"] ?? "").trim() === "") errors["title"] = messages.required;
  if (isEmptyDoc(bodyDoc)) errors["body"] = messages.required;
  const audience = audienceFromForm(
    form,
    teams.map((t) => t.id),
  );
  const parsed = validate(
    BoardPostInputSchema,
    {
      id: id ?? undefined,
      title: values["title"],
      body: bodyDoc,
      audience,
      requiresConfirmation: values[CONFIRM_FIELD] === "on",
    },
    FIELDS,
    messages,
  );
  if (!parsed.ok) return invalid({ ...parsed.errors, ...errors }, values);
  if (Object.keys(errors).length > 0) return invalid(errors, values);

  // Publishing needs somebody to read it: refuse before anything is saved, so a retry on the
  // new-post form does not leave a second draft behind.
  if (form.get("intent") === "publish" && audienceIsEmpty(parsed.data.audience)) {
    return invalid({ _form: (await getT("munkater.board.errors"))("noAudience") }, values);
  }

  let target: string;
  try {
    const row = await repos.board.upsert(ctx, parsed.data);
    target = row.id;
    if (form.get("intent") === "publish" && row.status === "draft") {
      await repos.board.publish(ctx, row.id);
    }
  } catch (error) {
    if (isContractError(error, "VALIDATION") && form.get("intent") === "publish") {
      // Publishing needs somebody to read it: the audience is the field to fix.
      return invalid({ _form: (await getT("munkater.board.errors"))("noAudience") }, values);
    }
    return invalid(repositoryErrors(error, [...FIELDS], messages), values);
  }
  redirect(`/munkater/hirek/${target}?mentve=1`);
}
