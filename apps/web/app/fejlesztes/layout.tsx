import type { ReactNode } from "react";
import { OperatorFrame } from "@/components/app/operator-frame";
import { assertDevRoutesVisible } from "@/lib/dev-routes";

// HIDE_DEV_ROUTES is read at runtime.
export const dynamic = "force-dynamic";

/**
 * Shell of the dev tools (`/fejlesztes/*`: outbox, component gallery, media library, editor): the
 * operator frame with a quiet "developer page" marker. Where the dev routes are not served the
 * 404 is raised here, so no frame wraps it.
 */
export default function DevToolsLayout({ children }: { children: ReactNode }) {
  assertDevRoutesVisible();
  return <OperatorFrame devMarker>{children}</OperatorFrame>;
}
