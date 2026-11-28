/**
 * Proof-of-work of the public site builder's bot check (no third party): the server hands out a
 * signed challenge, the browser searches a counter so that `sha256("<nonce>.<exp>.<bits>.<counter>")`
 * starts with `bits` zero bits, and sends the solution with the build request. Shared by the
 * server (verify) and the browser (solve); only Web Crypto and plain TypeScript.
 */

export interface PowChallenge {
  readonly v: 1;
  /** 16 random bytes, base64url: single use (replay protection on the server). */
  readonly nonce: string;
  /** Expiry, ms since epoch. */
  readonly exp: number;
  /** Required leading zero bits. */
  readonly bits: number;
  /** HMAC-SHA256 (base64url) of `powMessage(...)`, keyed with the server secret. */
  readonly sig: string;
}

export interface PowSolution extends PowChallenge {
  readonly counter: number;
}

export const powMessage = (c: Pick<PowChallenge, "nonce" | "exp" | "bits">): string =>
  `${c.nonce}.${c.exp}.${c.bits}`;

export const powInput = (
  c: Pick<PowChallenge, "nonce" | "exp" | "bits">,
  counter: number,
): string => `${powMessage(c)}.${counter}`;

export function hasLeadingZeroBits(bytes: Uint8Array, bits: number): boolean {
  let left = bits;
  for (const byte of bytes) {
    if (left <= 0) return true;
    if (left >= 8) {
      if (byte !== 0) return false;
      left -= 8;
    } else {
      return byte >> (8 - left) === 0;
    }
  }
  return left <= 0;
}

/** Finds a counter for the challenge (browser or Node >= 20). Yields to the event loop regularly. */
export async function solvePow(challenge: PowChallenge, signal?: AbortSignal): Promise<number> {
  const encoder = new TextEncoder();
  for (let counter = 0; ; counter++) {
    if (signal?.aborted) throw new Error("aborted");
    const digest = await globalThis.crypto.subtle.digest(
      "SHA-256",
      encoder.encode(powInput(challenge, counter)),
    );
    if (hasLeadingZeroBits(new Uint8Array(digest), challenge.bits)) return counter;
    if (counter % 4000 === 3999) await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
