import { isIP } from "node:net";
import { parseImportUrl } from "@churchy/contracts";
import { checkUrl } from "../ssrf";

export interface PublicUrl {
  /** What is crawled: origin and path only (no query string, no fragment). */
  readonly startUrl: string;
  readonly host: string;
}

/**
 * Validates the address a visitor typed: http/https, a public DNS name (no IP literal, no
 * single-label or internal name), port 80/443 only, no credentials. The fetcher checks every hop
 * again (SSRF guard); this is the early, cheap refusal. The query string and fragment are dropped
 * so they are never stored or logged. Returns null for anything else.
 */
export function validatePublicUrl(input: string): PublicUrl | null {
  if (input.length > 300) return null;
  const normalized = parseImportUrl(input);
  if (!normalized) return null;
  const checked = checkUrl(normalized);
  if (!checked.ok) return null;
  if (isIP(checked.host) !== 0) return null;
  const url = checked.url;
  const startUrl = `${url.protocol}//${url.host}${url.pathname === "" ? "/" : url.pathname}`;
  return { startUrl, host: checked.host };
}
