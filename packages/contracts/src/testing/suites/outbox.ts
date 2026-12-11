import { expect, it } from "vitest";
import { systemCtx } from "../../ctx";
import { defineContractSuite } from "../harness";

export const outboxContract = defineContractSuite("outbox", (t) => {
  it("stores a message in the ctx tenant and lists it newest first", async () => {
    const a = systemCtx(t.env.tenantA);
    const entry = {
      channel: "email" as const,
      template: "notify.digest" as const,
      recipient: { kind: "persona" as const, persona: "office" as const },
      tenantId: t.env.tenantA,
      params: { count: 1 },
    };
    const first = await t.repo.append(a, entry);
    const second = await t.repo.append(a, { ...entry, params: { count: 2 } });
    const listed = await t.repo.list(a);
    expect(listed.map((e) => e.id).slice(0, 2)).toEqual([second.id, first.id]);
    expect(listed.every((e) => e.tenantId === t.env.tenantA)).toBe(true);
    expect(await t.repo.list(systemCtx(t.env.tenantB))).not.toContainEqual(
      expect.objectContaining({ id: first.id }),
    );
  });
});
