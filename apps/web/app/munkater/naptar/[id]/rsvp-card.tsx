"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Button } from "@churchy/ui";
import type { InvitationResponse } from "@churchy/contracts";
import { useT } from "@/i18n/client";
import { respondToInvitation } from "@/server/event-invitation-actions";

const ANSWERS = ["yes", "maybe", "no"] as const;

/** The invited person's answer buttons (D-59 AC1): the email's link opens this page. */
export function RsvpCard({ eventId, response }: { eventId: string; response: InvitationResponse }) {
  const t = useT("munkater.eventInvites.rsvp");
  const answers = useT("munkater.eventInvites.panel.responses");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [current, setCurrent] = useState(response);
  const [failed, setFailed] = useState(false);

  const answer = (next: (typeof ANSWERS)[number]) =>
    start(async () => {
      setFailed(false);
      const result = await respondToInvitation(eventId, next);
      if (result.ok && result.value === "ok") {
        setCurrent(next);
        router.refresh();
      } else {
        setFailed(true);
      }
    });

  return (
    <section
      aria-labelledby="rsvp-heading"
      className="flex flex-col gap-3 border border-border bg-surface-raised p-4"
      data-testid="event-rsvp"
    >
      <h2 id="rsvp-heading" className="m-0 font-heading text-fs-5 font-bold">
        {t("heading")}
      </h2>
      <p className="m-0 text-muted">{t("lead")}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("heading")}>
        {ANSWERS.map((value) => (
          <Button
            key={value}
            variant={current === value ? "primary" : "outline"}
            aria-pressed={current === value}
            disabled={pending}
            onClick={() => answer(value)}
            data-testid={`rsvp-${value}`}
          >
            {t(value)}
          </Button>
        ))}
      </div>
      <p className="m-0 text-fs-3" role="status">
        {current === "pending" ? t("pending") : t("current", { answer: answers(current) })}
      </p>
      {failed ? (
        <Alert tone="danger" role="alert">
          {t("failed")}
        </Alert>
      ) : null}
    </section>
  );
}
