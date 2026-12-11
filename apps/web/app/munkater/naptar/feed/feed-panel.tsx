"use client";

import { useState, useTransition } from "react";
import { Alert, Button, Checkbox, Input } from "@churchy/ui";
import { useT } from "@/i18n/client";
import {
  disableEventFeed,
  regenerateEventFeed,
  updateEventFeed,
  type FeedOutcome,
} from "@/server/event-invitation-actions";

/**
 * The feed controls. The link comes back from the server once (when it is made or regenerated) and
 * lives only in this component's state; a reload never shows it again.
 */
export function FeedPanel({
  initiallyOn,
  initialHideDetails,
}: {
  initiallyOn: boolean;
  initialHideDetails: boolean;
}) {
  const t = useT("munkater.eventInvites.feed");
  const [on, setOn] = useState(initiallyOn);
  const [hideDetails, setHideDetails] = useState(initialHideDetails);
  const [link, setLink] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const run = (
    action: () => Promise<{ ok: boolean; value?: FeedOutcome }>,
    keepLink = false,
  ) =>
    start(async () => {
      setFailed(false);
      const result = await action();
      const value = result.ok ? result.value : undefined;
      if (value === undefined || value.status !== "ok") return setFailed(true);
      setOn(value.on);
      setHideDetails(value.hideDetails);
      setLink(keepLink ? link : value.link);
    });

  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="m-0 font-semibold">
        {on ? t("statusOn") : t("statusOff")}
      </p>
      <Alert tone="warning">{t("secretWarning")}</Alert>
      {failed ? (
        <Alert tone="danger" role="alert">
          {t("failed")}
        </Alert>
      ) : null}
      {link ? (
        <div className="flex flex-col gap-1">
          <label htmlFor="feed-link" className="font-semibold">
            {t("linkLabel")}
          </label>
          <Input id="feed-link" readOnly value={link} onFocus={(e) => e.target.select()} />
          <p className="m-0 text-fs-3 text-muted">{t("linkHelp")}</p>
        </div>
      ) : on ? (
        <p className="m-0 text-muted">{t("linkHidden")}</p>
      ) : null}

      <Checkbox
        label={t("hideDetails")}
        help={t("hideDetailsHelp")}
        checked={hideDetails}
        onChange={(e) => setHideDetails(e.target.checked)}
      />

      {!on ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => regenerateEventFeed(hideDetails));
          }}
        >
          <Checkbox
            label={t("consent")}
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <Button type="submit" className="self-start" disabled={pending || !consent}>
            {t("enable")}
          </Button>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => run(() => updateEventFeed(hideDetails), true)}
            >
              {t("saveOptions")}
            </Button>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => run(() => regenerateEventFeed(hideDetails))}
            >
              {t("regenerate")}
            </Button>
            <Button
              variant="ghostDanger"
              disabled={pending}
              onClick={() => run(() => disableEventFeed())}
            >
              {t("disable")}
            </Button>
          </div>
          <p className="m-0 text-fs-3 text-muted">{t("regenerateWarning")}</p>
        </div>
      )}
    </div>
  );
}
