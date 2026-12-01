/**
 * Navigation of the merged signed-in app (Munkatér, .scratch/redesign/spec.md §4.1): the
 * workspace sections and the website-editing (admin) sections in one sidebar. Both lists come in
 * already filtered by `can()` and module switches (`getWorkspaceSections()`,
 * `getAdminSections()`); this only decides where each one is listed. A section not named here
 * (added later) lands in a trailing group, so nothing disappears.
 */

export interface AppNavItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly area?: "workspace" | "admin" | "organization";
}

export const APP_NAV_GROUPS = [
  // The everyday places: listed first, without a group heading.
  { id: "main", items: ["today", "calendar", "rooms", "musicNotifications"] },
  {
    id: "music",
    items: [
      "worship",
      "songs",
      "musicEvents",
      "musicRehearsal",
      "projectionThemes",
      "musicMixer",
      "bibleTranslations",
    ],
  },
  { id: "people", items: ["directory", "teams", "musicCourses"] },
  { id: "hr", items: ["hr", "absences"] },
  {
    id: "website",
    items: [
      "adminHome",
      "announcements",
      "news",
      "events",
      "pages",
      "schedule",
      "locations",
      "staff",
      "requests",
      "appearance",
      "modules",
    ],
  },
  {
    id: "settings",
    items: ["users", "adminRooms", "setup", "plan", "billing", "domain", "orgLink", "orgPortal"],
  },
] as const;

export type AppNavGroupId = (typeof APP_NAV_GROUPS)[number]["id"] | "other";

export interface AppNavGroup {
  readonly id: AppNavGroupId;
  readonly items: readonly AppNavItem[];
}

/** Bottom-bar candidates on phones, in priority order; the first four the actor has are shown. */
const TAB_PRIORITY = ["today", "calendar", "rooms", "worship", "hr", "announcements"] as const;
const MAX_TABS = 4;

/** Groups the permitted sections; empty groups are dropped, duplicates keep their first place. */
export function groupAppNav(items: readonly AppNavItem[]): AppNavGroup[] {
  const known = new Set<string>(APP_NAV_GROUPS.flatMap((g) => g.items));
  const groups: AppNavGroup[] = APP_NAV_GROUPS.map((group) => ({
    id: group.id,
    items: group.items.flatMap((id) => items.filter((s) => s.id === id).slice(0, 1)),
  }));
  const seen = new Set<string>();
  groups.push({
    id: "other",
    items: items.filter((s) => !known.has(s.id) && !seen.has(s.id) && seen.add(s.id)),
  });
  return groups.filter((g) => g.items.length > 0);
}

/** The phone bottom bar: up to four of the actor's most-used destinations. */
export function appNavTabs(items: readonly AppNavItem[]): AppNavItem[] {
  return TAB_PRIORITY.flatMap((id) => items.filter((s) => s.id === id).slice(0, 1)).slice(
    0,
    MAX_TABS,
  );
}
