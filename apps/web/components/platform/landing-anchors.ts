import { demoModeEnabled } from "@/lib/demo/flag";

/**
 * The landing page's section anchors, shared by the platform header and footer so both menus
 * list the same sections. *Példa weboldalak* exists only in demo mode (the examples are the demo
 * churches), so outside the demo its anchor is left out instead of pointing at nothing.
 */
const ANCHORS = [
  { id: "how", href: "/#hogyan" },
  { id: "features", href: "/#funkciok" },
  { id: "examples", href: "/#peldak" },
  { id: "faq", href: "/#kerdesek" },
] as const;

export type LandingAnchor = (typeof ANCHORS)[number];

export function landingAnchors(): readonly LandingAnchor[] {
  return demoModeEnabled() ? ANCHORS : ANCHORS.filter((a) => a.id !== "examples");
}
