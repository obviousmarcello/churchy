import type { EventVisibility } from "@churchy/contracts";

/**
 * Which visibilities the merged event editor offers (owner decision 2026-12-06: one Események
 * section). Pure: the page computes the rights with `can()` and passes them in; the server actions
 * check the policy again (`event.create` / `event.edit` for website events, `music.event.manage`
 * for internal ones), so this only decides what the control offers.
 */

/** Where an event is saved: a website-calendar event (`repos.events`) or a music-calendar one. */
export type EventBackend = "site" | "music";

/** `new`: not saved yet; `site` / `music`: an existing event of that backend. */
export type EditorKind = "new" | "site" | "music";

export interface EditorRights {
  /** `can()` allows the website permission (`event.create`, or `event.edit` on an existing event). */
  readonly canPublic: boolean;
  /**
   * Where the actor's internal events go: the music events (`music.event.manage`), the website
   * calendars (`event.create`), or nowhere (no right to create internal events).
   */
  readonly internal: EventBackend | null;
}

/** The visibility options of the control, in display order; the current value is always there. */
export function visibilityChoices(
  kind: EditorKind,
  current: EventVisibility | null,
  rights: EditorRights,
): EventVisibility[] {
  const out: EventVisibility[] = [];
  if (kind === "music") {
    // Music-calendar events are internal: public ones live in a website calendar.
    out.push("staff", "private");
  } else {
    const internal = kind === "site" || rights.internal !== null;
    if (internal) out.push("staff");
    // A team event needs a team, which no form sets: only an existing one stays selectable.
    if (current === "team") out.push("team");
    if (internal) out.push("private");
    if (rights.canPublic || current === "public") out.push("public");
  }
  if (current !== null && !out.includes(current)) out.push(current);
  return out;
}

/** The backend that saves an event of this visibility; `null`: the actor may not create it. */
export function backendFor(
  kind: EditorKind,
  visibility: EventVisibility,
  rights: EditorRights,
): EventBackend | null {
  if (kind !== "new") return kind;
  if (visibility === "public") return rights.canPublic ? "site" : null;
  return rights.internal;
}
