import { beforeEach, describe, expect, it, vi } from "vitest";
import { systemCtx, type Ctx, type OutboxEntry, type Repositories } from "@churchy/contracts";
// eslint-disable-next-line no-restricted-imports -- seed-data fixtures + mock adapter, not application code
import { createDemoDatasetWithPersonas, DEMO_TENANT_IDS } from "@churchy/data-mock";
// eslint-disable-next-line no-restricted-imports -- test composition of the mock adapter
import { createMockRepositories, createMockStore, type MockStore } from "@churchy/data-mock";
import { notifyHrTicketChanged, notifyHrTicketCreated, hrTicketLink } from "./hr-notify";

// `session.ts` pulls in server-only modules; the notifier only needs `tenantMemberActors`.
vi.mock("server-only", () => ({}));

const NOW = new Date("2026-11-13T10:00:00+01:00");
const tenantId = DEMO_TENANT_IDS.catholic;
const { dataset, personas } = createDemoDatasetWithPersonas(NOW);

let store: MockStore;
let repos: Repositories;
let requesterCtx: Ctx;
let requesterPersonId: string;

const templates = (entries: OutboxEntry[]) => entries.map((e) => `${e.channel}:${e.template}`);
const deps = () => ({ repos, tenantId, now: NOW });

beforeEach(async () => {
  store = createMockStore(dataset, { now: () => NOW });
  repos = createMockRepositories(store);
  const people = await repos.people.list(systemCtx(tenantId));
  const user = personas.tenants[tenantId]?.["onkentes"] as string;
  const requester = people.find((p) => p.userId === user);
  requesterPersonId = requester?.id as string;
  requesterCtx = { tenantId, actor: { userId: user, personId: requesterPersonId } };
});

describe("HR ticket notifications (via notify(), not the repositories)", () => {
  it("creating a ticket tells the handler and the requester, reference only", async () => {
    const category = await repos.hr.upsertCategory(requesterCtx, {
      key: "panasz",
      name: "Panasz",
      fields: [{ type: "textarea", key: "leiras", label: "Leírás", required: true }],
    });
    const ticket = await repos.hr.createTicket(requesterCtx, {
      categoryId: category.id,
      requesterPersonId,
      subject: "Bizalmas tárgy (fiktív)",
      data: { leiras: "Bizalmas tartalom (fiktív)" },
    });
    // The repository itself sends nothing any more.
    expect(store.listOutbox()).toEqual([]);

    await notifyHrTicketCreated(deps(), ticket.id);
    const entries = store.listOutbox();
    expect(templates(entries)).toContain("email:hr.ticketCreated");
    expect(templates(entries)).toContain("email:hr.ticketReceived");
    const received = entries.find((e) => e.template === "hr.ticketReceived");
    expect(received?.recipient).toEqual({ kind: "person", personId: requesterPersonId });
    for (const entry of entries) {
      expect(entry.params).toMatchObject({ reference: ticket.reference });
      expect(Object.keys(entry.params)).toEqual(expect.arrayContaining(["link", "reference"]));
    }
    expect(JSON.stringify(entries)).not.toContain("Bizalmas");

    store.clearOutbox();
    await repos.hr.updateTicket(requesterCtx, ticket.id, { status: "folyamatban" });
    await notifyHrTicketChanged(deps(), ticket.id);
    const updated = store.listOutbox();
    expect(templates(updated)).toContain("email:hr.ticketUpdated");
    for (const entry of updated) {
      expect(entry.params).toMatchObject({
        reference: ticket.reference,
        link: hrTicketLink(ticket),
      });
      // Only the reference, the link and notify()'s own folding key: no subject, content or names.
      expect(Object.keys(entry.params).sort()).toEqual(["batchKey", "link", "reference"]);
      expect(entry.recipient).toEqual({ kind: "person", personId: requesterPersonId });
    }

    // An internal note and a reply by the requester themself stay silent.
    store.clearOutbox();
    await notifyHrTicketChanged(deps(), ticket.id, {
      reply: { internal: true, authorPersonId: null },
    });
    await notifyHrTicketChanged(deps(), ticket.id, {
      reply: { internal: false, authorPersonId: requesterPersonId },
    });
    expect(store.listOutbox()).toEqual([]);
  });

  it("tickets nobody is scoped to notify the HR handler persona; anonymous ones get no receipt", async () => {
    const category = await repos.hr.upsertCategory(requesterCtx, {
      key: "nevtelen",
      name: "Névtelen panasz",
      allowAnonymous: true,
    });
    const ticket = await repos.hr.createTicket(requesterCtx, {
      categoryId: category.id,
      requesterPersonId: null,
      anonymous: true,
      subject: "Névtelen bejelentés (fiktív)",
    });
    await notifyHrTicketCreated(deps(), ticket.id);
    const entries = store.listOutbox();
    expect(templates(entries).filter((t) => t.endsWith("hr.ticketReceived"))).toEqual([]);
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) expect(entry.template).toBe("hr.ticketCreated");
  });
});
