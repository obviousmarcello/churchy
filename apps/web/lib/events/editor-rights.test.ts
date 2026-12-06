import { describe, expect, it } from "vitest";
import { backendFor, visibilityChoices, type EditorRights } from "./editor-rights";

const both: EditorRights = { canPublic: true, internal: "music" };
const musicOnly: EditorRights = { canPublic: false, internal: "music" };
const websiteOnly: EditorRights = { canPublic: true, internal: "site" };
const nothing: EditorRights = { canPublic: false, internal: null };

describe("visibilityChoices", () => {
  it("offers public only where the website permission allows it", () => {
    expect(visibilityChoices("new", null, both)).toEqual(["staff", "private", "public"]);
    expect(visibilityChoices("new", null, musicOnly)).toEqual(["staff", "private"]);
    expect(visibilityChoices("new", null, websiteOnly)).toEqual(["staff", "private", "public"]);
  });

  it("offers nothing without any right to create", () => {
    expect(visibilityChoices("new", null, nothing)).toEqual([]);
  });

  it("never offers public for a music-calendar event", () => {
    expect(visibilityChoices("music", "staff", both)).toEqual(["staff", "private"]);
    expect(visibilityChoices("music", "private", musicOnly)).toEqual(["staff", "private"]);
  });

  it("lets a website event move between all visibilities, a team event stays", () => {
    expect(visibilityChoices("site", "public", both)).toEqual(["staff", "private", "public"]);
    expect(visibilityChoices("site", "team", both)).toEqual(["staff", "team", "private", "public"]);
  });

  it("keeps the current value selectable", () => {
    expect(visibilityChoices("site", "public", nothing)).toEqual(["staff", "private", "public"]);
  });
});

describe("backendFor", () => {
  it("saves public events as website events and internal ones where the actor may", () => {
    expect(backendFor("new", "public", both)).toBe("site");
    expect(backendFor("new", "staff", both)).toBe("music");
    expect(backendFor("new", "private", websiteOnly)).toBe("site");
  });

  it("refuses what the rights do not cover", () => {
    expect(backendFor("new", "public", musicOnly)).toBeNull();
    expect(backendFor("new", "staff", nothing)).toBeNull();
  });

  it("keeps an existing event on its backend", () => {
    expect(backendFor("music", "staff", both)).toBe("music");
    expect(backendFor("site", "public", both)).toBe("site");
  });
});
