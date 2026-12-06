import "server-only";

import type { EditorRights } from "@/lib/events/editor-rights";
import { canInChurch } from "@/server/content-admin";
import { moduleOnFor } from "@/server/modules";
import { getCurrentUser, type CurrentUser } from "@/server/music/auth";
import { isWorkspaceModuleOn } from "@/server/workspace-nav";

/**
 * What the actor may do in the merged Események section, from `can()` (owner decision 2026-12-06).
 * Two policy families meet here and both stay: the website's `event.*` actions (public events)
 * and the workspace's `music.event.manage` (internal events, with areas). Only used to decide what
 * the pages show; every server action checks its own action again (`withPolicy`).
 */
export interface EventRights {
  /** The music user, when the music events module is on and the actor may see music events. */
  readonly musicUser: CurrentUser | null;
  /** `music.event.manage` for at least one area: may create and edit internal (music) events. */
  readonly canManageMusic: boolean;
  /** `event.create`: may create website events (and website-calendar internal ones). */
  readonly canCreateSite: boolean;
  /** `event.delete`. */
  readonly canDeleteSite: boolean;
  /** The website *events* module is on (switch and plan): website events exist for this church. */
  readonly siteModuleOn: boolean;
}

/** The actor's rights in the events section; never throws for a missing module or role. */
export async function loadEventRights(): Promise<EventRights> {
  const [mayCreate, mayDelete, moduleOn, siteModuleOn] = await Promise.all([
    canInChurch("event.create"),
    canInChurch("event.delete"),
    isWorkspaceModuleOn("ws.music.events"),
    moduleOnFor("events"),
  ]);
  // Modules gate on top of `can()` (D-25): website events need the events module as well.
  const canCreateSite = mayCreate && siteModuleOn;
  const canDeleteSite = mayDelete && siteModuleOn;
  let musicUser: CurrentUser | null = null;
  let canManageMusic = false;
  if (moduleOn) {
    try {
      musicUser = await getCurrentUser();
      canManageMusic =
        musicUser !== null &&
        (musicUser.canEditEvents || (await musicUser.eventAreaIds()).length > 0);
    } catch {
      musicUser = null;
    }
  }
  return { musicUser, canManageMusic, canCreateSite, canDeleteSite, siteModuleOn };
}

/** The new-event rights (visibility choices): internal events go where the actor may create them. */
export function newEventRights(rights: EventRights): EditorRights {
  return {
    canPublic: rights.canCreateSite,
    internal: rights.canManageMusic ? "music" : rights.canCreateSite ? "site" : null,
  };
}
