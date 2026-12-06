import { describe, expect, it } from "vitest";
import { readEntitlementSources, type EntitlementsQueryable } from "./entitlement-sources";

const T1 = "11111111-1111-4111-8111-111111111111";
const O1 = "33333333-3333-4333-8333-333333333333";

const entitlements = {
  customDomain: true,
  storageGb: 20,
  maxEditors: null,
  modules: ["news"],
  footerCredit: false,
  workspaceAllowed: true,
  wsTier: "none",
  wsModules: [],
  maxWorkspaceUsers: null,
  musicResearchPerMonth: 0,
};
const planRow = (key: string, kind: string) => ({
  key,
  name: key,
  kind,
  price_monthly: 1,
  price_yearly: 10,
  entitlements,
});

/** A scripted connection: `handler` answers by statement text. */
function fake(handler: (text: string, values: readonly unknown[]) => unknown[]) {
  const calls: string[] = [];
  const db: EntitlementsQueryable = {
    async query(text, values = []) {
      calls.push(text);
      return { rows: handler(text, values) as never[] };
    },
  };
  return { db, calls };
}

describe("readEntitlementSources", () => {
  it("returns null for a non-uuid id without querying", async () => {
    const { db, calls } = fake(() => []);
    expect(await readEntitlementSources(db, "t-demo")).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("returns null for an unknown tenant or a missing plan", async () => {
    expect(await readEntitlementSources(fake(() => []).db, T1)).toBeNull();
    const noPlan = fake((text) =>
      /from tenants/.test(text)
        ? [{ plan_key: "teljes", ws_tier: "none", organization_id: null }]
        : [],
    );
    expect(await readEntitlementSources(noPlan.db, T1)).toBeNull();
  });

  it("reads the website plan only, without a deal lookup", async () => {
    const { db, calls } = fake((text) => {
      if (/from tenants/.test(text))
        return [{ plan_key: "ingyenes", ws_tier: "none", organization_id: null }];
      if (/from plans/.test(text)) return [planRow("ingyenes", "website")];
      return [];
    });
    const sources = await readEntitlementSources(db, T1);
    expect(sources?.websitePlan.key).toBe("ingyenes");
    expect(sources?.workspacePlan).toBeNull();
    expect(sources?.deal).toBeNull();
    expect(calls.some((c) => /from deals/.test(c))).toBe(false);
  });

  it("adds the workspace plan of the tier and the deal in force", async () => {
    const { db } = fake((text, values) => {
      if (/from tenants/.test(text))
        return [{ plan_key: "teljes", ws_tier: "s50", organization_id: O1 }];
      if (/from plans/.test(text)) {
        expect(values[0]).toEqual(["teljes", "ws_s50"]);
        return [planRow("teljes", "website"), planRow("ws_s50", "workspace")];
      }
      if (/from deals/.test(text))
        return [{ id: "d1", plan_keys: ["teljes"], valid_from: "2026-01-01", valid_to: null }];
      return [];
    });
    const sources = await readEntitlementSources(db, T1);
    expect(sources?.workspacePlan?.key).toBe("ws_s50");
    expect(sources?.deal).toEqual({
      id: "d1",
      planKeys: ["teljes"],
      validFrom: "2026-01-01",
      validTo: null,
    });
  });

  it("has no deal when none is in force", async () => {
    const { db } = fake((text) => {
      if (/from tenants/.test(text))
        return [{ plan_key: "teljes", ws_tier: "none", organization_id: O1 }];
      if (/from plans/.test(text)) return [planRow("teljes", "website")];
      return [];
    });
    expect((await readEntitlementSources(db, T1))?.deal).toBeNull();
  });
});
