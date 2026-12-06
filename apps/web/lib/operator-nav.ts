import type { PermissionNavItem } from "./permissions/nav";

/** Labels of the operator navigation (from `platform.operator.items`). */
export interface OperatorNavLabels {
  siteBuilder: string;
  tenants: string;
  outbox: string;
  components: string;
  media: string;
  editor: string;
}

/** The dev tools under `/fejlesztes`, in menu order. */
export const DEV_TOOL_IDS = ["outbox", "components", "media", "editor"] as const;
export type DevToolId = (typeof DEV_TOOL_IDS)[number];

const DEV_TOOL_HREFS: Record<DevToolId, string> = {
  outbox: "/fejlesztes/kimeno-levelek",
  components: "/fejlesztes/komponensek",
  media: "/fejlesztes/media",
  editor: "/fejlesztes/szerkeszto",
};

/**
 * Navigation of the Churchy operator frame (platform console + dev tools). The site builder
 * declares the platform action it needs, so `filterNav()` decides with `can()`; the dev tools have
 * no policy action (they are gated by the environment, `devRoutesHidden()`), so the caller passes
 * `devTools: false` where they are not served.
 */
export function buildOperatorNav(
  labels: OperatorNavLabels,
  options: { devTools: boolean },
): { readonly main: readonly PermissionNavItem[]; readonly dev: readonly PermissionNavItem[] } {
  return {
    main: [
      {
        id: "siteBuilder",
        label: labels.siteBuilder,
        href: "/platform/webhely-epito",
        requires: {
          action: "platform.siteBuilder.use",
          resource: () => ({ kind: "platform" as const }),
        },
      },
      {
        id: "tenants",
        label: labels.tenants,
        href: "/platform/egyhazak",
        requires: {
          action: "platform.tenant.view",
          resource: () => ({ kind: "platform" as const }),
        },
      },
    ],
    dev: options.devTools
      ? DEV_TOOL_IDS.map((id) => ({ id, label: labels[id], href: DEV_TOOL_HREFS[id] }))
      : [],
  };
}
