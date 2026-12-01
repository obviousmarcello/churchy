import { describe, expect, it } from "vitest";
import { appNavTabs, groupAppNav, type AppNavItem } from "./app-shell-nav";

const item = (id: string): AppNavItem => ({ id, label: id, href: `/x/${id}` });

describe("groupAppNav", () => {
  it("puts workspace and website sections into their groups, in the declared order", () => {
    const groups = groupAppNav(
      ["news", "today", "hr", "songs", "worship", "adminHome", "calendar", "users"].map(item),
    );
    expect(groups.map((g) => [g.id, g.items.map((i) => i.id)])).toEqual([
      ["main", ["today", "calendar"]],
      ["music", ["worship", "songs"]],
      ["hr", ["hr"]],
      ["website", ["adminHome", "news"]],
      ["settings", ["users"]],
    ]);
  });

  it("keeps an unknown section in a trailing group, once", () => {
    const groups = groupAppNav([item("today"), item("future"), item("future")]);
    expect(groups.at(-1)).toEqual({ id: "other", items: [item("future")] });
  });

  it("drops empty groups", () => {
    expect(groupAppNav([])).toEqual([]);
  });
});

describe("appNavTabs", () => {
  it("offers the four most-used places the actor has, in priority order", () => {
    const tabs = appNavTabs(["hr", "worship", "calendar", "today", "rooms", "news"].map(item));
    expect(tabs.map((t) => t.id)).toEqual(["today", "calendar", "rooms", "worship"]);
  });

  it("falls back to fewer tabs for a narrow role", () => {
    expect(appNavTabs([item("news"), item("announcements")]).map((t) => t.id)).toEqual([
      "announcements",
    ]);
  });
});
