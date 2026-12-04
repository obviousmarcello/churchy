import { render } from "@react-email/render";
import { EMAIL_TEMPLATES } from "./registry";
import type {
  EmailContext,
  EmailParams,
  EmailTemplateKey,
  PushPayload,
  RenderedEmail,
} from "./types";

/**
 * Renders a notification email through the real React Email pipeline: subject, HTML and a
 * plain-text alternative laid out from the same content (not converted from the HTML). Used by the demo outbox viewer today and by the sending worker
 * (`packages/notify`, pg-boss) later, so what the demo shows is what would be sent.
 */
export async function renderEmail(
  template: EmailTemplateKey,
  params: EmailParams,
  ctx: EmailContext,
): Promise<RenderedEmail> {
  const { Component, subject, push, text } = EMAIL_TEMPLATES[template];
  const element = <Component params={params} ctx={ctx} />;
  const html = await render(element);
  return {
    subject: subject(params, ctx),
    html,
    text: text(params, ctx),
    link: push(params, ctx).link,
  };
}

/** Title, body and tap target of the push notification of a template. */
export function renderPush(
  template: EmailTemplateKey,
  params: EmailParams,
  ctx: EmailContext,
): PushPayload {
  return EMAIL_TEMPLATES[template].push(params, ctx);
}
