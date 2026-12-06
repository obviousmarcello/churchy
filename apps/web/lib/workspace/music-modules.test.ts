import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { WorkspaceModuleKeySchema, type WorkspaceModuleKey } from "@churchy/contracts";
import { workspaceModuleId } from "../plans/modules";
// eslint-disable-next-line no-restricted-imports -- seed-data check (plan catalog), not application code
import { defaultDemoDataset } from "@churchy/data-mock";
import { entitlements } from "../plans/entitlements";
import { musicParent } from "./plan-tier";

const MUSIC = WorkspaceModuleKeySchema.options.filter((k) => k.startsWith("ws.music."));
const messages = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../messages/hu.json"), "utf8"),
);
const modulok = messages.admin.modules.workspace.items as Record<
  string,
  { title: string; help: string }
>;
const labels = messages.admin.plan.modules?.workspace ?? undefined;

describe("music module registry", () => {
  it("has the songs module as the only root", () => {
    expect(MUSIC.filter((k) => musicParent(k) === null)).toEqual(["ws.music.songs"]);
  });

  it("has a registered parent and no cycle for every module", () => {
    for (const key of MUSIC) {
      const seen = new Set<WorkspaceModuleKey>();
      let at: WorkspaceModuleKey | null = key;
      while (at !== null) {
        expect(seen.has(at), `cycle at ${key}`).toBe(false);
        seen.add(at);
        const parent: WorkspaceModuleKey | null = musicParent(at);
        if (parent !== null) expect(MUSIC).toContain(parent);
        at = parent;
      }
      expect(seen.has("ws.music.songs")).toBe(true);
    }
  });

  it("is in every workspace plan of the catalog", () => {
    const plans = defaultDemoDataset().plans.filter((p) => p.kind === "workspace");
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) {
      for (const key of MUSIC) {
        expect(plan.entitlements.wsModules, `${plan.key} ${key}`).toContain(key);
      }
    }
  });

  it("is in no module list without a workspace plan", () => {
    const none = defaultDemoDataset().plans.find((p) => p.key === "teljes");
    const sources = {
      websitePlan: none!,
      workspacePlan: null,
      deal: null,
    };
    expect(entitlements(sources).wsModules).toEqual([]);
  });

  it("has a message id, a title and a help text in /munkater/weboldal/modulok", () => {
    for (const key of MUSIC) {
      const id = workspaceModuleId(key);
      const entry = modulok[id];
      expect(entry?.title, `${key} title`).toBeTruthy();
      expect(entry?.help, `${key} help`).toBeTruthy();
    }
    if (labels) for (const key of MUSIC) expect(labels[workspaceModuleId(key)]).toBeTruthy();
  });

  it("has unique message ids", () => {
    const ids = MUSIC.map(workspaceModuleId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
