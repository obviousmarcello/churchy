import type { ReactNode } from "react";
import { requireModule } from "@/server/modules";

/**
 * Following up an anonymous ticket by its code (D-74): the page itself needs `ws.hr`; a thread of
 * a *confidential* category is checked against `ws.hr.confidential` when it opens.
 */
export default async function AnonymousLayout({ children }: { children: ReactNode }) {
  await requireModule("ws.hr");
  return <>{children}</>;
}
