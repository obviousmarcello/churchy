/**
 * The Munkatér sign-in address of a church and the snippets it can paste into its own website
 * (Munkatér-only plan, SDD §4.1). Pure. The snippets carry no script, no tracking parameter and no
 * external stylesheet: the button is styled inline, so its look does not depend on our CSS.
 */

/** App base domain (`<slug>.churchy.hu`), the same default as host resolution. */
export const DEFAULT_APP_BASE_DOMAIN = "churchy.hu";

/** `https://<slug>.churchy.hu/munkater`. */
export function loginUrl(slug: string, appBaseDomain: string = DEFAULT_APP_BASE_DOMAIN): string {
  return `https://${slug}.${appBaseDomain}/munkater`;
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escapes text for HTML text and double-quoted attribute values. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch);
}

/** Inline style of the button: colours, padding and font are all spelled out. */
export const LOGIN_BUTTON_STYLE = [
  "display:inline-block",
  "padding:12px 20px",
  "background-color:#1f4d3a",
  "color:#ffffff",
  "text-decoration:none",
  "font-family:Arial,Helvetica,sans-serif",
  "font-size:16px",
  "font-weight:bold",
  "line-height:1.2",
  "border-radius:6px",
].join(";");

/** A plain link: `<a href="…">text</a>`. */
export function loginLinkSnippet(url: string, text: string): string {
  return `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`;
}

/** A button-looking link with inline style only. */
export function loginButtonSnippet(url: string, text: string): string {
  return `<a href="${escapeHtml(url)}" style="${LOGIN_BUTTON_STYLE}">${escapeHtml(text)}</a>`;
}
