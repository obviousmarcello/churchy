/** Mock repository: the outbox (D-54). Reads and writes the store the outbox viewer lists. */
import type { OutboxEntry, OutboxRepo } from "@churchy/contracts";
import { staffTenant, writeTenant, type RepoDeps } from "./helpers";

export function mockOutbox({ store }: RepoDeps): OutboxRepo {
  return {
    async append(ctx, entry) {
      const tenantId = writeTenant(ctx);
      const { at, ...draft } = entry;
      return store.appendOutbox({ ...draft, tenantId }, at);
    },
    async list(ctx, options = {}) {
      const tenantId = staffTenant(ctx);
      if (tenantId === null) return [];
      const newestFirst: OutboxEntry[] = store.listOutbox({ tenantId }).reverse();
      return options.limit === undefined
        ? newestFirst
        : newestFirst.slice(0, Math.max(0, Math.floor(options.limit)));
    },
  };
}
