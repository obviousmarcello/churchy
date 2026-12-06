import type { ReactNode } from "react";
import { requireModule } from "@/server/modules";

/**
 * *Bizalmas ügyek* (D-74): the inbox of confidential matters belongs to the `ws.hr.confidential`
 * module. With it off (switch or plan) the route is a 404 and the tickets stay untouched.
 */
export default async function ConfidentialLayout({ children }: { children: ReactNode }) {
  await requireModule("ws.hr", "ws.hr.confidential");
  return <>{children}</>;
}
