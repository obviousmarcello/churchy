import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { OperatorFrame } from "@/components/app/operator-frame";
import { canServer } from "@/lib/permissions/server";

// The frame depends on who is acting and on HIDE_DEV_ROUTES (read at runtime).
export const dynamic = "force-dynamic";

/**
 * Shell of the platform console (`/platform/*`): the operator frame (app shell, Churchy as the
 * context), not the marketing header and footer. For anyone who may not use the console the route
 * does not exist: the 404 is raised here, so no frame (and no navigation) wraps it.
 */
export default async function PlatformConsoleLayout({ children }: { children: ReactNode }) {
  if (!(await canServer("platform.siteBuilder.use", { kind: "platform" }))) notFound();
  return <OperatorFrame>{children}</OperatorFrame>;
}
