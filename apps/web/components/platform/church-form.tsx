"use client";

import { useRouter } from "next/navigation";
import { useTransition, type FormEvent, type ReactNode } from "react";
import type { PolicyResult } from "@/server/policy";

export interface ChurchFormProps {
  tenantId: string;
  /** Which part of the screen the form saves; the page shows its result under that part. */
  part: "plan" | "modules";
  /** Policy-wrapped server action bound to the church; returns the outcome. */
  action: (form: FormData) => Promise<PolicyResult<string>>;
  className?: string;
  children: ReactNode;
}

/**
 * A form of the per-church screen. The server action decides (`withPolicy`); this only sends the
 * form and reloads the page with the outcome, which the page shows as a message.
 */
export function ChurchForm({ tenantId, part, action, className, children }: ChurchFormProps) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    start(async () => {
      const result = await action(data);
      const outcome = result.ok ? result.value : "denied";
      router.replace(
        `/platform/egyhazak/${encodeURIComponent(tenantId)}?resz=${part}&eredmeny=${outcome}`,
      );
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className={className} aria-busy={pending}>
      {children}
    </form>
  );
}
