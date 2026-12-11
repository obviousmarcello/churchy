import type { ComponentType } from "react";
import {
  EmailFrame,
  emailFrameText,
  type EmailFooter,
  type EmailFrameProps,
  type Fact,
} from "./frame";
import { absoluteLink, linkOf } from "./params";
import type { EmailContext, EmailParams, EmailTemplateKey, PushPayload, Translate } from "./types";

export interface EmailTemplateProps {
  params: EmailParams;
  ctx: EmailContext;
}

/** What differs between templates; the copy itself lives in `messages/hu.json` (`email.<key>`). */
export interface TemplateSpec {
  /**
   * Values for the `{placeholders}` of the template's messages. Together with `facts` this is the
   * ONLY place a template reads message params, which is what keeps request and HR mails down to
   * reference, category and link (enforced by `templates.test.tsx`).
   */
  values?: (params: EmailParams, t: Translate) => Record<string, string>;
  /** Labelled rows under the text; labels are messages under `email.labels`. */
  facts?: (params: EmailParams, t: Translate) => Fact[];
  /**
   * Further links under the button (e.g. the one-tap answer links of a duty request). Each `param`
   * is an app path in a message param; a missing or non-path value leaves the link out.
   */
  secondary?: readonly { param: string; label: (t: Translate) => string }[];
  /** Whether `params.link` becomes a button (default true). */
  link?: boolean;
  /**
   * A quoted block of free text under the facts, line breaks kept. Only the contact form uses it
   * (its email delivers the visitor's message to the office, D-12); never set for request or HR
   * templates.
   */
  quote?: (params: EmailParams, t: Translate) => { label: string; text: string } | null;
  /**
   * Who the message reaches, which decides the footer: why they got it and whether they can change
   * it. `member` (default) has a Munkatér account and notification settings; `office` is the
   * parish office inbox; `visitor` sent something through the public site; `invited` has no
   * account yet.
   */
  audience?: EmailAudience;
}

export type EmailAudience = "member" | "office" | "visitor" | "invited";

export interface EmailTemplate {
  key: EmailTemplateKey;
  Component: ComponentType<EmailTemplateProps>;
  subject(params: EmailParams, ctx: EmailContext): string;
  push(params: EmailParams, ctx: EmailContext): PushPayload;
  /** The plain-text alternative, laid out from the same content as the HTML. */
  text(params: EmailParams, ctx: EmailContext): string;
}

/** Where people change which notifications they get (Munkatér, Értesítések). */
const SETTINGS_PATH = "/munkater/ertesitesek";

/** Builds the React Email component, the subject and the push text of one template key. */
export function defineTemplate(key: EmailTemplateKey, spec: TemplateSpec = {}): EmailTemplate {
  const hasLink = spec.link ?? true;
  const audience = spec.audience ?? "member";
  const valuesOf = (params: EmailParams, t: Translate) => spec.values?.(params, t) ?? {};

  function frameProps(params: EmailParams, ctx: EmailContext): EmailFrameProps {
    const { t } = ctx;
    const values = valuesOf(params, t);
    const url = hasLink ? linkOf(params, ctx.baseUrl) : null;
    return {
      preheader: t(`${key}.preheader`, values),
      heading: t(`${key}.heading`, values),
      paragraphs: [t(`${key}.body`, values)],
      facts: spec.facts?.(params, t),
      quote: spec.quote?.(params, t) ?? null,
      action: url ? { label: t(`${key}.cta`, values), url } : null,
      secondary: (spec.secondary ?? []).flatMap((s) => {
        const href = absoluteLink(params[s.param], ctx.baseUrl);
        return href ? [{ label: s.label(t), url: href }] : [];
      }),
      linkFallbackLabel: t("layout.linkFallback"),
      churchName: ctx.churchName,
      brand: t("layout.brand"),
      footer: footerFor(audience, ctx),
    };
  }

  function Component({ params, ctx }: EmailTemplateProps) {
    return <EmailFrame {...frameProps(params, ctx)} />;
  }
  Component.displayName = `Email(${key})`;

  return {
    key,
    Component,
    text: (params, ctx) => emailFrameText(frameProps(params, ctx)),
    subject: (params, ctx) => ctx.t(`${key}.subject`, valuesOf(params, ctx.t)),
    push: (params, ctx) => ({
      title: ctx.t(`${key}.pushTitle`, valuesOf(params, ctx.t)),
      body: ctx.t(`${key}.pushBody`, valuesOf(params, ctx.t)),
      link: hasLink ? linkOf(params, ctx.baseUrl) : null,
    }),
  };
}

function footerFor(audience: EmailAudience, ctx: EmailContext): EmailFooter {
  const { t } = ctx;
  const canChange = audience === "member" || audience === "office";
  const settings = absoluteLink(SETTINGS_PATH, ctx.baseUrl);
  return {
    why: t(`layout.why.${audience}`),
    settings:
      canChange && settings
        ? { text: t("layout.settingsText"), label: t("layout.settingsLabel"), url: settings }
        : null,
    notice: t("layout.footerNotice"),
  };
}
