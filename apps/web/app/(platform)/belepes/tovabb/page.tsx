import { redirect } from "next/navigation";
import { signedInDestination } from "@/server/auth";

/**
 * After a sign-in step (e-mail link, new password, 2FA, context choice): sends the person on to
 * the next step or to their area. Reads only; the decision is `signedInDestination()`.
 */
export default async function ContinuePage(): Promise<never> {
  redirect(await signedInDestination());
}
