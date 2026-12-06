import type { WorkspaceModuleKey, WsTier } from "@churchy/contracts";
import { includesWorkspaceModule, type Entitlements } from "@/lib/plans/entitlements";

/**
 * Workspace plan tiers (D-53 AC5, SDD §20.1): the workspace plan caps the active workspace users
 * (`entitlements().maxWorkspaceUsers`). A warning shows from 90 % of the cap, new invitations are
 * blocked at 100 %; deactivated users are not counted.
 *
 * Which modules a plan includes is plan data (`entitlements().wsModules`); there is no module
 * list per tier here (D-87: `entitlements()` is the only place that reads what a plan includes).
 */

export const WARNING_RATIO = 0.9;

export type TierLevel = "ok" | "warning" | "full" | "disabled";

/** What the tier status needs from `entitlements()`. */
export type TierSource = Pick<Entitlements, "wsTier" | "maxWorkspaceUsers">;

export interface TierStatus {
  readonly tier: WsTier;
  readonly cap: number;
  readonly used: number;
  /** `disabled`: no workspace; `warning`: ≥ 90 % of the cap; `full`: cap reached. */
  readonly level: TierLevel;
  readonly canInvite: boolean;
}

/** Tier status for `activeUsers` (callers pass only active, non-deactivated users). */
export function tierStatus(ent: TierSource, activeUsers: number): TierStatus {
  const tier = ent.wsTier;
  const cap = ent.maxWorkspaceUsers ?? 0;
  const used = Math.max(0, Math.floor(activeUsers));
  if (cap === 0) return { tier, cap, used, level: "disabled", canInvite: false };
  const level: TierLevel = used >= cap ? "full" : used >= cap * WARNING_RATIO ? "warning" : "ok";
  return { tier, cap, used, level, canInvite: level !== "full" };
}

/**
 * Whether a workspace module is on: the plan must include it (`entitlements().wsModules`) and the
 * tenant must not have switched it off (`siteConfig.workspaceModules`, an explicit `false`). Music
 * modules are the exception: off until the church switches them on (`true`), and the parent
 * module must be on too.
 */
export function moduleEnabled(
  ent: Pick<Entitlements, "wsModules">,
  overrides: Partial<Record<WorkspaceModuleKey, boolean>> | undefined,
  key: WorkspaceModuleKey,
): boolean {
  if (!includesWorkspaceModule(ent, key)) return false;
  if (!key.startsWith(MUSIC_PREFIX)) return overrides?.[key] !== false;
  // Music modules are off until the church switches them on, and need their parent module.
  const parent = musicParent(key);
  return overrides?.[key] === true && (parent === null || moduleEnabled(ent, overrides, parent));
}

const MUSIC_PREFIX = "ws.music.";

/** `ws.music.songs.pdfs` → `ws.music.songs`; `ws.music.song-rights`, `ws.music.sheet` → `ws.music.songs`; `ws.music.sheet.midi-out` → `ws.music.sheet.metronome`. */
export function musicParent(key: WorkspaceModuleKey): WorkspaceModuleKey | null {
  if (key === "ws.music.songs") return null;
  if (
    key === "ws.music.song-rights" ||
    key === "ws.music.sheet" ||
    key === "ws.music.events" ||
    key === "ws.music.mixer" ||
    key === "ws.music.rehearsal" ||
    key === "ws.music.courses"
  )
    return "ws.music.songs";
  if (key === "ws.music.projection" || key === "ws.music.scripture") return "ws.music.events";
  if (key === "ws.music.sheet.midi-out") return "ws.music.sheet.metronome";
  const parent = key.slice(0, key.lastIndexOf("."));
  return parent.startsWith(MUSIC_PREFIX) ? (parent as WorkspaceModuleKey) : null;
}
