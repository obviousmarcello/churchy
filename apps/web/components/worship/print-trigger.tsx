"use client";

import { Button } from "@churchy/ui";

/** Opens the browser's print dialog (*Nyomtatás / PDF*: "Save as PDF" is in the same dialog). */
export function PrintTrigger({ label }: { label: string }) {
  return (
    <Button type="button" size="sm" onClick={() => window.print()} data-testid="plan-print-now">
      {label}
    </Button>
  );
}
