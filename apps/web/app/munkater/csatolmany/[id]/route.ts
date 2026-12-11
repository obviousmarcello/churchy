import { moduleOnFor } from "@/server/modules";
import { withPolicyRoute, type PolicyScope } from "@/server/policy";
import { getRequestRepositories } from "@/server/repositories";
import { getRequestContext } from "@/server/session";
import {
  ATTACHMENT_URL_SECONDS,
  getAttachmentStorage,
  StorageNotConfiguredError,
} from "@/server/attachment-storage";
import { resolveAttachment, viewResourceFor } from "@/server/attachments";

// Download of a workspace attachment (D-65 AC4, SDD §24.5). Never public: the actor must pass
// `attachment.view` for the plan the file belongs to (`?terv=<plan id>` names the plan of a plan
// item), the file must not be disabled or taken down, and the answer is a redirect to a signed
// storage URL that works for 5 minutes. `?letoltes=1` saves the file under its own name.
// Every denial is an empty 404 (a person who may not see a file does not learn that it exists).
// No response is cached or indexed.

const HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
} as const;

type Route = { params: Promise<{ id: string }> };

async function resource(scope: PolicyScope, request: Request, route: Route) {
  const { tenantId } = await getRequestContext();
  if (tenantId === undefined || !(await moduleOnFor("ws.worship"))) return null;
  const { id } = await route.params;
  const repos = await getRequestRepositories();
  const found = await resolveAttachment(
    repos,
    scope.ctx,
    tenantId,
    id,
    new URL(request.url).searchParams.get("terv"),
  );
  if (found === null || found.attachment.disabled) return null;
  return viewResourceFor(scope.actor, found.resources);
}

export const GET = withPolicyRoute(
  "attachment.view",
  resource,
  async (scope, request: Request, route: Route) => {
    const { id } = await route.params;
    const repos = await getRequestRepositories();
    const attachment = await repos.attachments.get(scope.ctx, id);
    const notFound = () => new Response(null, { status: 404, headers: HEADERS });
    if (attachment === null || attachment.disabled || attachment.mediaId === null)
      return notFound();
    // a taken-down hash is never served, even if a row slipped past `disabled`
    if (
      attachment.contentHash !== null &&
      (await repos.attachments.isHashBlocked(scope.ctx, attachment.contentHash))
    ) {
      return notFound();
    }
    const media = await repos.media.get(scope.ctx, attachment.mediaId);
    if (media === null) return notFound();

    let url: string | null;
    try {
      const download = new URL(request.url).searchParams.has("letoltes");
      url = await getAttachmentStorage(scope.ctx.actor.userId).signedUrl(
        scope.resource.tenantId,
        media.storageKey,
        {
          expiresIn: ATTACHMENT_URL_SECONDS,
          ...(download ? { downloadName: media.filename } : {}),
        },
      );
    } catch (error) {
      if (error instanceof StorageNotConfiguredError) {
        return new Response(null, { status: 503, headers: HEADERS });
      }
      throw error;
    }
    if (url === null) return notFound();
    return new Response(null, { status: 302, headers: { ...HEADERS, Location: url } });
  },
  { conceal: true },
);
