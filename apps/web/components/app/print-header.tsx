"use client";

import { useEffect, useState } from "react";
import { FormattedDate } from "@churchy/ui";

/**
 * The head of every printed page of the app (the shell's own chrome is hidden on paper): the
 * church's name, the product name and the date of the print. Invisible on screen (`print.css`).
 * The date is set after mount and again on `beforeprint`, so a tab left open prints today's date
 * and the server render stays free of a clock.
 */
export function PrintHeader({
  church,
  app,
  printedOn,
}: {
  church: string;
  app: string;
  printedOn: string;
}) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const update = () => setNow(new Date());
    update();
    window.addEventListener("beforeprint", update);
    return () => window.removeEventListener("beforeprint", update);
  }, []);

  return (
    <header className="ws-print-header" data-testid="print-header" aria-hidden="true">
      <p className="ws-print-church">{church}</p>
      <p className="ws-print-meta">
        {app}
        {now ? (
          <>
            {" · "}
            {printedOn} <FormattedDate value={now} />
          </>
        ) : null}
      </p>
    </header>
  );
}
