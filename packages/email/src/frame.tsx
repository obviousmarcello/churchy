import type { CSSProperties } from "react";
import { Body, Head, Html, Preview } from "@react-email/components";

/**
 * Shared layout of every notification email, in the product's look (DESIGN.md, "The Well-Kept
 * Office") under email constraints: nested tables, inline styles, a 600 px sheet, no images.
 *
 * - The church's name leads the sheet; Churchy is the quiet wordmark beside it and the sender in
 *   the footer.
 * - Mail clients ignore CSS variables and (here) web fonts, so the palette is inlined and Figtree
 *   falls back to the platform UI sans. Every text pair reaches 7:1 (AAA) except the footer, which
 *   keeps 4.5:1 or more.
 * - Dark mode: `color-scheme` meta plus a `prefers-color-scheme` block for clients that honour it
 *   (Apple Mail, iOS Mail, Outlook.com, Thunderbird). The light palette avoids pure black and pure
 *   white (ink #131a16 on #fcfdfc) so clients that invert on their own (Gmail apps, Outlook
 *   desktop) land on a readable dark pair instead of a glaring one.
 * - The button is a bulletproof one: a coloured table cell around the link, and a VML round
 *   rectangle for Outlook on Windows, which ignores padding and radius on links.
 */
const color = {
  page: "#f5f8f6",
  sheet: "#fcfdfc",
  text: "#131a16",
  muted: "#414a45",
  border: "#dce1de",
  primary: "#005f3f",
  onPrimary: "#ffffff",
} as const;

const dark = {
  page: "#0d100e",
  sheet: "#161b18",
  text: "#e8ecea",
  muted: "#afb6b2",
  border: "#2a2f2d",
  primary: "#6ccea1",
  onPrimary: "#07120d",
} as const;

const sans =
  "Figtree, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif";

/** Class hooks for the dark and narrow-screen styles below (inline styles carry the light look). */
const css = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
body { margin: 0; padding: 0; -webkit-text-size-adjust: 100%; }
a { color: inherit; }
@media (prefers-color-scheme: dark) {
  .em-page { background-color: ${dark.page} !important; }
  .em-sheet { background-color: ${dark.sheet} !important; border-color: ${dark.border} !important; }
  .em-ink { color: ${dark.text} !important; }
  .em-muted { color: ${dark.muted} !important; }
  .em-rule { border-color: ${dark.border} !important; }
  .em-btn { background-color: ${dark.primary} !important; }
  .em-btn-text { color: ${dark.onPrimary} !important; }
  .em-link { color: ${dark.primary} !important; }
}
@media only screen and (max-width: 480px) {
  .em-pad { padding-left: 20px !important; padding-right: 20px !important; }
  .em-title { font-size: 26px !important; line-height: 32px !important; }
  .em-fact-label, .em-fact-value { display: block !important; width: 100% !important; box-sizing: border-box; }
  .em-fact-label { padding-bottom: 0 !important; padding-right: 0 !important; }
  .em-fact-value { border-top: 0 !important; padding-top: 2px !important; }
  .em-btn-cell, .em-btn-cell a { display: block !important; width: 100% !important; box-sizing: border-box; }
}
`;

const styles = {
  page: { backgroundColor: color.page, color: color.text, fontFamily: sans, margin: 0, padding: 0 },
  sheet: {
    backgroundColor: color.sheet,
    border: `1px solid ${color.border}`,
    borderRadius: "8px",
  },
  church: {
    color: color.text,
    fontSize: "17px",
    fontWeight: 700,
    lineHeight: "24px",
    letterSpacing: "-0.005em",
  },
  brand: {
    color: color.muted,
    fontSize: "14px",
    fontWeight: 700,
    lineHeight: "24px",
    letterSpacing: "-0.01em",
    textAlign: "right",
  },
  heading: {
    color: color.text,
    fontFamily: sans,
    fontSize: "30px",
    fontWeight: 700,
    letterSpacing: "-0.02em",
    lineHeight: "36px",
    margin: "0 0 14px",
  },
  paragraph: { color: color.text, fontSize: "17px", lineHeight: "26px", margin: "0 0 16px" },
  factLabel: {
    color: color.muted,
    fontSize: "15px",
    lineHeight: "22px",
    padding: "10px 16px 10px 0",
    borderTop: `1px solid ${color.border}`,
    verticalAlign: "top",
    width: "34%",
  },
  factValue: {
    color: color.text,
    fontSize: "16px",
    fontWeight: 600,
    lineHeight: "22px",
    padding: "10px 0",
    borderTop: `1px solid ${color.border}`,
    fontVariantNumeric: "tabular-nums",
    verticalAlign: "top",
  },
  quoteLabel: { color: color.muted, fontSize: "15px", lineHeight: "22px", margin: "0 0 4px" },
  quote: {
    borderLeft: `3px solid ${color.border}`,
    color: color.text,
    fontSize: "17px",
    lineHeight: "25px",
    margin: "0 0 8px",
    padding: "2px 0 2px 14px",
    whiteSpace: "pre-line",
  },
  buttonCell: {
    backgroundColor: color.primary,
    borderRadius: "6px",
    textAlign: "center",
  },
  button: {
    color: color.onPrimary,
    display: "inline-block",
    fontFamily: sans,
    fontSize: "17px",
    fontWeight: 600,
    lineHeight: "20px",
    padding: "14px 24px",
    textDecoration: "none",
    // Outlook on Windows gets the VML button instead of this link.
    msoHide: "all",
  } as CSSProperties,
  fallback: {
    color: color.muted,
    fontSize: "14px",
    lineHeight: "21px",
    margin: "16px 0 0",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
  footer: { color: color.muted, fontSize: "13px", lineHeight: "20px", margin: "0 0 6px" },
  footerLink: { color: color.primary, textDecoration: "underline" },
} satisfies Record<string, CSSProperties>;

export interface Fact {
  label: string;
  value: string;
}

export interface EmailFrameProps {
  /** `<html lang>` — the product is Hungarian only. */
  lang?: string;
  preheader: string;
  heading: string;
  paragraphs: readonly string[];
  facts?: readonly Fact[];
  /** Quoted free text (line breaks kept), e.g. a contact form message. */
  quote?: { label: string; text: string } | null;
  /** Call to action; rendered only when there is a link. */
  action?: { label: string; url: string } | null;
  /** Further plain links under the call to action (e.g. accept / decline in one tap). */
  secondary?: readonly { label: string; url: string }[];
  linkFallbackLabel: string;
  churchName: string;
  /** The quiet product wordmark beside the church name. */
  brand: string;
  /** Footer: why the message arrived, how to change that, and who sent it. */
  footer: EmailFooter;
}

export interface EmailFooter {
  /** Why the recipient got this message. */
  why: string;
  /** Where the recipient changes which notifications they get; none for people without an account. */
  settings?: { text: string; label: string; url: string } | null;
  /** The automatic-sender notice (Churchy sent it, do not reply). */
  notice: string;
}

/** `bgcolor` still paints the cell where a client strips `style`, but React's td type omits it. */
const legacyBgcolor = (value: string) => ({ bgcolor: value }) as object;

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** VML round rectangle for Outlook on Windows, hidden from every other client by the comment. */
function outlookButton({ label, url }: { label: string; url: string }): string {
  const width = Math.min(Math.max(label.length * 10 + 56, 160), 520);
  return (
    `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" ` +
    `xmlns:w="urn:schemas-microsoft-com:office:word" href="${escapeHtml(url)}" ` +
    `style="height:48px;v-text-anchor:middle;width:${width}px;" arcsize="13%" stroke="f" ` +
    `fillcolor="${color.primary}"><w:anchorlock/><center style="color:${color.onPrimary};` +
    `font-family:Arial,sans-serif;font-size:17px;font-weight:600;">${escapeHtml(label)}` +
    `</center></v:roundrect><![endif]-->`
  );
}

export function EmailFrame({
  lang = "hu",
  preheader,
  heading,
  paragraphs,
  facts = [],
  quote = null,
  action = null,
  secondary = [],
  linkFallbackLabel,
  churchName,
  brand,
  footer,
}: EmailFrameProps) {
  return (
    <Html lang={lang}>
      <Head>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </Head>
      <Preview>{preheader}</Preview>
      <Body style={styles.page} className="em-page">
        <table
          role="presentation"
          width="100%"
          cellPadding={0}
          cellSpacing={0}
          border={0}
          bgcolor={color.page}
          className="em-page"
          style={{ backgroundColor: color.page }}
        >
          <tbody>
            <tr>
              <td align="center" style={{ padding: "24px 12px 32px" }}>
                <table
                  role="presentation"
                  width="100%"
                  cellPadding={0}
                  cellSpacing={0}
                  border={0}
                  bgcolor={color.sheet}
                  className="em-sheet"
                  style={{ ...styles.sheet, maxWidth: "600px", width: "100%" }}
                >
                  <tbody>
                    <tr>
                      <td className="em-pad" style={{ padding: "20px 32px 16px" }}>
                        <table
                          role="presentation"
                          width="100%"
                          cellPadding={0}
                          cellSpacing={0}
                          border={0}
                        >
                          <tbody>
                            <tr>
                              <td className="em-ink" style={styles.church}>
                                {churchName}
                              </td>
                              <td className="em-muted" style={styles.brand} width="1%">
                                {brand}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td
                        className="em-rule"
                        style={{ borderTop: `1px solid ${color.border}`, fontSize: 0, height: 0 }}
                      />
                    </tr>
                    <tr>
                      <td className="em-pad" style={{ padding: "32px 32px 8px" }}>
                        <h1 className="em-title em-ink" style={styles.heading}>
                          {heading}
                        </h1>
                        {paragraphs.map((paragraph) => (
                          <p key={paragraph} className="em-ink" style={styles.paragraph}>
                            {paragraph}
                          </p>
                        ))}
                        {facts.length > 0 ? (
                          <table
                            role="presentation"
                            width="100%"
                            cellPadding={0}
                            cellSpacing={0}
                            border={0}
                            style={{
                              margin: "8px 0 24px",
                              borderBottom: `1px solid ${color.border}`,
                            }}
                            className="em-rule"
                          >
                            <tbody>
                              {facts.map((fact) => (
                                <tr key={fact.label}>
                                  <td
                                    className="em-fact-label em-muted em-rule"
                                    style={styles.factLabel}
                                  >
                                    {fact.label}
                                  </td>
                                  <td
                                    className="em-fact-value em-ink em-rule"
                                    style={styles.factValue}
                                  >
                                    {fact.value}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : null}
                        {quote ? (
                          <>
                            <p className="em-muted" style={styles.quoteLabel}>
                              {quote.label}
                            </p>
                            <p className="em-ink em-rule" style={styles.quote}>
                              {quote.text}
                            </p>
                          </>
                        ) : null}
                        {action ? (
                          <>
                            <table
                              role="presentation"
                              cellPadding={0}
                              cellSpacing={0}
                              border={0}
                              style={{ margin: "8px 0 0" }}
                            >
                              <tbody>
                                <tr>
                                  <td
                                    className="em-btn em-btn-cell"
                                    {...legacyBgcolor(color.primary)}
                                    align="center"
                                    style={styles.buttonCell}
                                  >
                                    <span
                                      dangerouslySetInnerHTML={{ __html: outlookButton(action) }}
                                    />
                                    <a
                                      href={action.url}
                                      className="em-btn-text"
                                      style={styles.button}
                                    >
                                      {action.label}
                                    </a>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                            <p className="em-muted" style={styles.fallback}>
                              {linkFallbackLabel} {action.url}
                            </p>
                          </>
                        ) : null}
                        {secondary.map((link) => (
                          <p key={link.url} className="em-muted" style={styles.fallback}>
                            <a href={link.url} className="em-link" style={styles.footerLink}>
                              {link.label}
                            </a>
                          </p>
                        ))}
                      </td>
                    </tr>
                    <tr>
                      <td className="em-pad" style={{ padding: "16px 32px 28px" }}>
                        <table
                          role="presentation"
                          width="100%"
                          cellPadding={0}
                          cellSpacing={0}
                          border={0}
                        >
                          <tbody>
                            <tr>
                              <td
                                className="em-rule"
                                style={{
                                  borderTop: `1px solid ${color.border}`,
                                  padding: "16px 0 0",
                                }}
                              >
                                <p className="em-muted" style={styles.footer}>
                                  {footer.why}
                                </p>
                                {footer.settings ? (
                                  <p className="em-muted" style={styles.footer}>
                                    {footer.settings.text}{" "}
                                    <a
                                      href={footer.settings.url}
                                      className="em-link"
                                      style={styles.footerLink}
                                    >
                                      {footer.settings.label}
                                    </a>
                                  </p>
                                ) : null}
                                {/* The notice names Churchy as the sender, the product's quiet mention. */}
                                <p className="em-muted" style={styles.footer}>
                                  {footer.notice}
                                </p>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </Body>
    </Html>
  );
}

/** Column width the plain-text facts are aligned to. */
const labelWidth = (facts: readonly Fact[]) => Math.max(0, ...facts.map((f) => f.label.length)) + 2;

/**
 * Plain-text alternative of the same message: church name, a rule, the title, the text, aligned
 * facts, the quoted message, the link on its own line, then the footer. No markup, no upper-casing.
 */
export function emailFrameText({
  heading,
  paragraphs,
  facts = [],
  quote = null,
  action = null,
  secondary = [],
  churchName,
  brand,
  footer,
}: EmailFrameProps): string {
  const rule = "-".repeat(40);
  const blocks: string[] = [`${churchName}  ·  ${brand}`, rule, heading, ...paragraphs];
  if (facts.length > 0) {
    const width = labelWidth(facts);
    blocks.push(facts.map((f) => `${`${f.label}:`.padEnd(width)}${f.value}`).join("\n"));
  }
  if (quote) blocks.push(`${quote.label}:\n${quote.text}`);
  if (action) blocks.push(`${action.label}:\n${action.url}`);
  for (const link of secondary) blocks.push(`${link.label}:\n${link.url}`);
  blocks.push(rule);
  const footerLines = [footer.why];
  if (footer.settings) {
    footerLines.push(`${footer.settings.text} ${footer.settings.url}`);
  }
  footerLines.push(footer.notice);
  blocks.push(footerLines.join("\n"));
  return `${blocks.join("\n\n")}\n`;
}
