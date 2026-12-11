import type { Ctx, Repositories } from "@churchy/contracts";
import { getRequestNow } from "@/server/clock";
import type { RotaNotifyJob } from "@/server/rota-notify";

/** The `notify()` job parameters of a server action: its ctx and repositories at the request clock. */
export async function rotaNotifyJob(ctx: Ctx, repos: Repositories): Promise<RotaNotifyJob> {
  return { ctx, repos, now: await getRequestNow() };
}
