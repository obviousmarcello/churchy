"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Button, Checkbox, Fieldset, Input, Select } from "@churchy/ui";
import type { EventVisibility } from "@churchy/contracts";
import { EntityField } from "@/components/admin/content/entity-form";
import { FormField } from "@/components/admin/form-field";
import { useT } from "@/i18n/client";
import type { FieldDef, FormState as SiteFormState } from "@/lib/admin/content-form";
import { backendFor, type EditorKind, type EditorRights } from "@/lib/events/editor-rights";
import type { PolicyResult } from "@/server/policy";
import type { FormState as MusicFormState } from "@/server/music/form-state";

/**
 * The one event form of the Események section (owner decision 2026-12-06). A visibility control
 * decides what the event is: *Nyilvános* shows the website fields (webcím, kategória, leírás …) and
 * saves a website event (`event.create` / `event.edit`); the internal choices save a music-calendar
 * event (`music.event.manage`) with its own fields (hossz, YouTube, területek, ismétlődés), or a
 * website-calendar event for a person who may only edit the website. The server actions check the
 * policy again: this form only decides what to show and where to post.
 */

type SiteAction = (
  previous: SiteFormState,
  form: FormData,
) => Promise<PolicyResult<SiteFormState | undefined>>;
type MusicAction = (
  previous: MusicFormState,
  form: FormData,
) => Promise<PolicyResult<MusicFormState>>;

type State =
  | { status: "idle" }
  | { status: "invalid"; errors: Record<string, string>; values: Record<string, string> }
  | { status: "denied" };

const IDLE: State = { status: "idle" };
const SITE_IDLE: SiteFormState = { status: "idle" };
const MUSIC_IDLE: MusicFormState = { status: "idle", message: null, fieldErrors: {} };

export interface EventEditorValues {
  title: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: string;
  youtubeUrl: string;
  slug: string;
  calendarId: string;
  locationId: string;
  category: string;
  body: string;
}

export interface EventEditorProps {
  kind: EditorKind;
  rights: EditorRights;
  /** Offered visibilities, labelled (`visibilityChoices()`). */
  choices: readonly { value: EventVisibility; label: string }[];
  visibility: EventVisibility;
  values: EventEditorValues;
  /** Website-calendar events: the calendars and places to choose from. */
  calendars: readonly { value: string; label: string }[];
  locations: readonly { value: string; label: string }[];
  /** Music areas the actor may choose (area-role users); omitted: everyone (the root area). */
  areaOptions?: readonly { id: string; name: string }[];
  /** A new internal event may repeat (a series is created). */
  showRecurrence: boolean;
  /** Posts a website event (create, or update bound to the event id). */
  siteAction: SiteAction;
  /** Posts a music-calendar event (create, or update). */
  musicAction: MusicAction;
  /** Hidden fields of the music update (`id`, `recurrenceId`). */
  hidden?: Record<string, string>;
  submitLabel: string;
  cancelHref: string;
  /** Extra controls under the visibility select (e.g. why public is not offered). */
  visibilityHelp?: string;
  testId?: string;
}

const controlClass =
  "block w-full min-h-(--control-h-md) rounded-control border border-border-strong bg-surface-raised " +
  "px-4 py-2 text-fs-3 text-text hover:border-text focus-visible:border-primary " +
  "aria-[invalid=true]:border-danger aria-[invalid=true]:bg-danger-soft";

function formValues(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    if (typeof value === "string" && !(name in out)) out[name] = value;
  }
  return out;
}

/** A group of fields that is hidden, and with `disabled` not even posted, when it does not apply. */
function Group({
  shown,
  active,
  children,
  testId,
}: {
  shown: boolean;
  active: boolean;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <fieldset
      disabled={!active}
      className={shown ? "m-0 flex min-w-0 flex-col gap-5 border-0 p-0" : "hidden"}
      data-testid={testId}
    >
      {children}
    </fieldset>
  );
}

export function EventEditorForm({
  kind,
  rights,
  choices,
  visibility: initialVisibility,
  values,
  calendars,
  locations,
  areaOptions,
  showRecurrence,
  siteAction,
  musicAction,
  hidden,
  submitLabel,
  cancelHref,
  visibilityHelp,
  testId,
}: EventEditorProps) {
  const t = useT("admin.content.events");
  const fieldT = useT("admin.content.events.fields");
  const formT = useT("admin.content.form");
  const music = useT("music.events");
  const [visibility, setVisibility] = useState<EventVisibility>(initialVisibility);
  const backend = backendFor(kind, visibility, rights);
  const isSite = backend === "site";
  const isMusic = backend === "music";
  const isPublic = visibility === "public";
  // Only what this actor can post is in the page at all (no hidden website fields for a person
  // who may not publish, no music fields for one who may not manage music events).
  const hasSite = kind === "site" || rights.canPublic || rights.internal === "site";
  const hasMusic = kind === "music" || rights.internal === "music";

  const [state, formAction, pending] = useActionState<State, FormData>(async (_previous, form) => {
    const posted = formValues(form);
    if (backend === "site") {
      const result = await siteAction(SITE_IDLE, form);
      if (!result.ok) return { status: "denied" };
      const value = result.value;
      return value?.status === "invalid"
        ? { status: "invalid", errors: value.errors, values: value.values }
        : IDLE;
    }
    if (backend === "music") {
      const result = await musicAction(MUSIC_IDLE, form);
      if (!result.ok) return { status: "denied" };
      const value = result.value;
      if (value.status !== "error") return IDLE;
      const errors: Record<string, string> = {};
      for (const [name, messages] of Object.entries(value.fieldErrors)) {
        if (messages[0] !== undefined) errors[name] = messages[0];
      }
      if (value.message) errors["_form"] = value.message;
      return { status: "invalid", errors, values: posted };
    }
    return { status: "denied" };
  }, IDLE);

  const summaryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status !== "idle") summaryRef.current?.focus();
  }, [state]);

  const shown: Record<string, string> =
    state.status === "invalid" ? state.values : { ...values, visibility: initialVisibility };
  const errors = state.status === "invalid" ? state.errors : {};
  const value = (name: keyof EventEditorValues) => shown[name] ?? values[name];
  const optional = formT("optional");

  const siteField = (field: FieldDef) => (
    <EntityField
      field={field}
      value={shown[field.name] ?? ""}
      error={errors[field.name]}
      optionalLabel={optional}
    />
  );
  const general = errors["_form"] ?? null;

  return (
    <form
      action={formAction}
      noValidate
      className="flex max-w-2xl flex-col gap-5"
      data-testid={testId}
    >
      {state.status !== "idle" ? (
        <div ref={summaryRef} tabIndex={-1} className="outline-none" data-testid="form-errors">
          <Alert
            tone="danger"
            title={state.status === "denied" ? formT("deniedTitle") : formT("invalidTitle")}
          >
            {state.status === "denied" ? <p>{formT("deniedBody")}</p> : null}
            {state.status === "invalid" ? <p>{general ?? formT("invalidBody")}</p> : null}
          </Alert>
        </div>
      ) : null}

      {Object.entries(hidden ?? {}).map(([name, v]) => (
        <input key={name} type="hidden" name={name} value={v} />
      ))}

      <Input
        name="title"
        label={fieldT("title")}
        required
        maxLength={200}
        defaultValue={value("title")}
        error={errors["title"]}
      />

      <Select
        name="visibility"
        label={fieldT("visibility")}
        help={visibilityHelp ?? fieldT("visibilityHelp")}
        value={visibility}
        onChange={(event) => setVisibility(event.target.value as EventVisibility)}
        options={choices.map((c) => ({ value: c.value, label: c.label }))}
        error={errors["visibility"]}
        data-testid="event-visibility"
      />

      <FormField label={fieldT("startsAt")} required error={errors["startsAt"]}>
        {(control) => (
          <input
            {...control}
            type="datetime-local"
            name="startsAt"
            defaultValue={value("startsAt")}
            className={controlClass}
          />
        )}
      </FormField>

      {/* Website events (and internal ones of a website editor): end, calendar and place. */}
      {hasSite ? (
        <>
          <Group shown={isSite} active={isSite} testId="event-site-fields">
            {siteField({ kind: "datetime-local", name: "endsAt", label: fieldT("endsAt") })}
            {siteField({
              kind: "select",
              name: "calendarId",
              label: fieldT("calendarId"),
              required: true,
              options: calendars,
            })}
            {siteField({
              kind: "select",
              name: "locationId",
              label: fieldT("locationId"),
              placeholder: fieldT("locationNone"),
              options: locations,
            })}
          </Group>

          {/* What only the website shows: revealed by the visibility "Nyilvános". Kept in the form of
          an existing website event (posted, hidden) so changing the visibility loses nothing. */}
          <Group
            shown={isSite && isPublic}
            active={isSite && (isPublic || kind === "site")}
            testId="event-website-fields"
          >
            <Fieldset legend={t("form.websiteHeading")} description={t("form.websiteHelp")}>
              {siteField({
                kind: "text",
                name: "slug",
                label: fieldT("slug"),
                help: fieldT("slugHelp"),
              })}
              {siteField({ kind: "text", name: "category", label: fieldT("category") })}
              {siteField({
                kind: "content",
                name: "body",
                label: fieldT("body"),
                help: fieldT("bodyHelp"),
                rows: 8,
              })}
            </Fieldset>
          </Group>
        </>
      ) : null}

      {/* Internal events of the music calendar: length, stream, areas, repetition. */}
      {hasMusic ? (
        <Group shown={isMusic} active={isMusic} testId="event-internal-fields">
          <Input
            name="durationMinutes"
            type="number"
            min={1}
            max={1440}
            label={music("fields.duration")}
            defaultValue={value("durationMinutes")}
            error={errors["durationMinutes"]}
          />
          <Input
            name="youtubeUrl"
            label={music("fields.youtube")}
            help={music("fields.youtubeHint")}
            defaultValue={value("youtubeUrl")}
            error={errors["youtubeUrl"]}
          />
          {areaOptions ? (
            <Fieldset legend={music("new.areas")} description={music("new.areasHint")}>
              {areaOptions.map((area, index) => (
                <Checkbox
                  key={area.id}
                  name="areaIds"
                  value={area.id}
                  label={area.name}
                  defaultChecked={index === 0}
                />
              ))}
            </Fieldset>
          ) : null}
          {showRecurrence ? (
            <Select
              name="recurrence"
              label={music("fields.rrule")}
              help={music("fields.rruleHint")}
              defaultValue="none"
              options={[
                { value: "none", label: music("fields.rruleNone") },
                { value: "weekly", label: music("fields.rruleWeekly") },
                { value: "biweekly", label: music("fields.rruleBiweekly") },
                { value: "monthly", label: music("fields.rruleMonthly") },
              ]}
            />
          ) : null}
        </Group>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Button type="submit" disabled={pending || backend === null} data-testid="form-submit">
          {submitLabel}
        </Button>
        <Link
          href={cancelHref}
          className="inline-flex min-h-11 items-center px-2 font-semibold text-primary"
        >
          {formT("cancel")}
        </Link>
      </div>
    </form>
  );
}
