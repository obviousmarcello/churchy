import type { CSSProperties } from "react";
import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";

/**
 * Shared layout of every notification email, in the product's look (DESIGN.md): the church's name
 * first, Churchy only as the quiet sender in the footer. Mail clients ignore CSS variables and web
 * fonts, so the palette is inlined and Figtree falls back to the platform sans; every text pair
 * reaches 7:1 (AAA) except the footer, which keeps 4.5:1 or more.
 */
const color = {
  page: "#f5f8f6",
  card: "#ffffff",
  text: "#131a16",
  muted: "#414a45",
  border: "#dce1de",
  primary: "#005f3f",
  onPrimary: "#ffffff",
} as const;

const sans = "Figtree, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const styles = {
  body: {
    backgroundColor: color.page,
    color: color.text,
    fontFamily: sans,
    margin: 0,
    padding: "24px 12px",
  },
  card: {
    backgroundColor: color.card,
    border: `1px solid ${color.border}`,
    borderRadius: "8px",
    maxWidth: "560px",
    padding: "28px 28px 24px",
  },
  church: {
    color: color.text,
    fontSize: "15px",
    fontWeight: 600,
    lineHeight: "22px",
    margin: "0 0 20px",
  },
  heading: {
    color: color.text,
    fontFamily: sans,
    fontSize: "24px",
    fontWeight: 600,
    letterSpacing: "-0.01em",
    lineHeight: "30px",
    margin: "0 0 12px",
  },
  paragraph: { color: color.text, fontSize: "16px", lineHeight: "25px", margin: "0 0 16px" },
  factLabel: {
    color: color.muted,
    fontSize: "15px",
    lineHeight: "22px",
    padding: "6px 12px 6px 0",
    borderTop: `1px solid ${color.border}`,
    verticalAlign: "top",
  },
  factValue: {
    color: color.text,
    fontSize: "15px",
    fontWeight: 600,
    lineHeight: "22px",
    padding: "6px 0",
    borderTop: `1px solid ${color.border}`,
  },
  button: {
    backgroundColor: color.primary,
    borderRadius: "6px",
    color: color.onPrimary,
    display: "inline-block",
    fontSize: "16px",
    fontWeight: 600,
    lineHeight: "20px",
    padding: "12px 20px",
    textDecoration: "none",
  },
  quoteLabel: { color: color.muted, fontSize: "15px", lineHeight: "22px", margin: "0 0 4px" },
  quote: {
    borderLeft: `3px solid ${color.border}`,
    color: color.text,
    fontSize: "16px",
    lineHeight: "24px",
    margin: "0 0 20px",
    padding: "2px 0 2px 14px",
    whiteSpace: "pre-line",
  },
  fallback: {
    color: color.muted,
    fontSize: "14px",
    lineHeight: "21px",
    margin: "16px 0 0",
    wordBreak: "break-all",
  },
  rule: { borderColor: color.border, margin: "24px 0 14px" },
  footer: { color: color.muted, fontSize: "13px", lineHeight: "20px", margin: "0 0 4px" },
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
  linkFallbackLabel: string;
  churchName: string;
  footerNotice: string;
}

export function EmailFrame({
  lang = "hu",
  preheader,
  heading,
  paragraphs,
  facts = [],
  quote = null,
  action = null,
  linkFallbackLabel,
  churchName,
  footerNotice,
}: EmailFrameProps) {
  return (
    <Html lang={lang}>
      <Head />
      <Preview>{preheader}</Preview>
      <Body style={styles.body}>
        <Container style={styles.card}>
          <Text style={styles.church}>{churchName}</Text>
          <Heading as="h1" style={styles.heading}>
            {heading}
          </Heading>
          {paragraphs.map((paragraph) => (
            <Text key={paragraph} style={styles.paragraph}>
              {paragraph}
            </Text>
          ))}
          {facts.length > 0 ? (
            <Section style={{ margin: "0 0 20px" }}>
              {facts.map((fact) => (
                <Row key={fact.label}>
                  <Column style={styles.factLabel}>{fact.label}</Column>
                  <Column style={styles.factValue}>{fact.value}</Column>
                </Row>
              ))}
            </Section>
          ) : null}
          {quote ? (
            <>
              <Text style={styles.quoteLabel}>{quote.label}</Text>
              <Text style={styles.quote}>{quote.text}</Text>
            </>
          ) : null}
          {action ? (
            <>
              <Section style={{ margin: "8px 0 0" }}>
                <Button href={action.url} style={styles.button}>
                  {action.label}
                </Button>
              </Section>
              <Text style={styles.fallback}>
                {linkFallbackLabel} {action.url}
              </Text>
            </>
          ) : null}
          <Hr style={styles.rule} />
          {/* The notice names Churchy as the sender; it is the product's only mention. */}
          <Text style={styles.footer}>{footerNotice}</Text>
        </Container>
      </Body>
    </Html>
  );
}
