import { flaggedKeys, includedStaff, type SetupDraft } from "./draft";
import type { Invite, SetupSettings } from "./invites";
import type { ModuleSelection } from "./modules";

/**
 * The checklist on the last page of the wizard (D-34 AC2: owner checklist): what the wizard
 * already did and what is left, each with a link into the admin where it is finished. Nothing is
 * stored yet in Phase A, so the first items are "done" by the draft, the rest by the owner later.
 */
export const CHECKLIST_ITEMS = [
  "basics",
  "appearance",
  "schedule",
  "locations",
  "staff",
  "users",
  "workspace",
  "domain",
  "launch",
] as const;

/**
 * The checklist of a Munkatér-only church: no website to finish, but its own address and the
 * sign-in link to put on it.
 */
export const MUNKATER_ONLY_CHECKLIST_ITEMS = [
  "externalSite",
  "login",
  "users",
  "workspace",
] as const;

export type ChecklistId =
  (typeof CHECKLIST_ITEMS)[number] | (typeof MUNKATER_ONLY_CHECKLIST_ITEMS)[number];

export interface ChecklistItem {
  id: ChecklistId;
  done: boolean;
  href: string;
}

export interface SetupOutcome {
  /** The imported draft site; `null` for a Munkatér-only church (no website to draft). */
  draft: SetupDraft | null;
  /** The church's own website address (Munkatér-only choice), when given. */
  externalSiteUrl?: string | null;
  modules: ModuleSelection;
  invites: readonly Invite[];
  settings: SetupSettings;
}

const OWN_SITE_PAGE = "/munkater/beallitasok/sajat-weboldal";

export function buildChecklist({
  draft,
  modules,
  invites,
  externalSiteUrl,
}: SetupOutcome): ChecklistItem[] {
  const workspace = Object.values(modules).some(Boolean);
  if (draft === null) {
    return [
      { id: "externalSite", done: Boolean(externalSiteUrl), href: OWN_SITE_PAGE },
      { id: "login", done: false, href: OWN_SITE_PAGE },
      { id: "users", done: invites.length > 0, href: "/munkater/beallitasok/felhasznalok" },
      { id: "workspace", done: workspace, href: "/munkater" },
    ];
  }
  const flagged = flaggedKeys(draft);
  const none = (prefix: string) => !flagged.some((k) => k.startsWith(prefix));
  const done: Record<(typeof CHECKLIST_ITEMS)[number], boolean> = {
    basics: draft.name.trim() !== "" && none("name") && none("denomination"),
    appearance: none("theme"),
    schedule: draft.serviceTimes.length > 0 && none("serviceTime:"),
    locations: draft.locations.length > 0 && none("location:"),
    staff: includedStaff(draft).length > 0,
    users: invites.length > 0,
    workspace,
    domain: false,
    launch: false,
  };
  const href: Record<(typeof CHECKLIST_ITEMS)[number], string> = {
    basics: "/munkater/weboldal/megjelenes",
    appearance: "/munkater/weboldal/megjelenes",
    schedule: "/munkater/weboldal/rend",
    locations: "/munkater/weboldal/helyszinek",
    staff: "/munkater/weboldal/munkatarsak",
    users: "/munkater/beallitasok/felhasznalok",
    workspace: "/munkater",
    domain: "/munkater/beallitasok/domain",
    launch: "/munkater/weboldal",
  };
  return CHECKLIST_ITEMS.map((id) => ({ id, done: done[id], href: href[id] }));
}

export function checklistProgress(items: readonly ChecklistItem[]): {
  done: number;
  total: number;
} {
  return { done: items.filter((i) => i.done).length, total: items.length };
}
