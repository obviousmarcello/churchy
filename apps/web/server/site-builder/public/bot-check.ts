import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  hasLeadingZeroBits,
  powInput,
  powMessage,
  type PowChallenge,
} from "@/lib/site-builder/pow";

/**
 * The bot-protection step of the public builder, behind an interface so a third-party check
 * (Cloudflare Turnstile, hCaptcha) can replace it once the owner decides. Today: a self-made
 * proof-of-work plus a honeypot field, no third party.
 */
export interface BotCheck {
  /** A fresh challenge for the browser to solve. */
  issue(now?: Date): PowChallenge;
  /** Whether the proof is valid, fresh and unused. Consumes it (single use). */
  verify(proof: unknown, now?: Date): Promise<boolean>;
}

const ProofSchema = z.object({
  /** Honeypot: a field no human sees; bots fill it. Must be empty. */
  website: z.string().max(200).optional(),
  pow: z.object({
    v: z.literal(1),
    nonce: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
    exp: z.number().int(),
    bits: z.number().int().min(1).max(32),
    sig: z.string().min(20).max(100),
    counter: z
      .number()
      .int()
      .min(0)
      .max(2 ** 40),
  }),
});

export interface PowBotCheckOptions {
  readonly secret: string;
  readonly bits: number;
  readonly ttlMs: number;
  /** Atomically records a nonce; false if it was already used (replay). Shared across instances. */
  readonly claimOnce: (nonce: string, now: Date) => Promise<boolean>;
}

export class PowBotCheck implements BotCheck {
  constructor(private readonly options: PowBotCheckOptions) {}

  private sign(c: Pick<PowChallenge, "nonce" | "exp" | "bits">): string {
    return createHmac("sha256", this.options.secret)
      .update(`pow|${powMessage(c)}`)
      .digest("base64url");
  }

  issue(now: Date = new Date()): PowChallenge {
    const base = {
      nonce: randomBytes(16).toString("base64url"),
      exp: now.getTime() + this.options.ttlMs,
      bits: this.options.bits,
    };
    return { v: 1, ...base, sig: this.sign(base) };
  }

  async verify(proof: unknown, now: Date = new Date()): Promise<boolean> {
    const parsed = ProofSchema.safeParse(proof);
    if (!parsed.success) return false;
    const { website, pow } = parsed.data;
    if (website !== undefined && website.trim() !== "") return false;
    if (pow.bits < this.options.bits) return false;
    if (pow.exp <= now.getTime() || pow.exp - now.getTime() > this.options.ttlMs + 1000)
      return false;
    const expected = Buffer.from(this.sign(pow));
    const given = Buffer.from(pow.sig);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
    const digest = createHash("sha256").update(powInput(pow, pow.counter)).digest();
    if (!hasLeadingZeroBits(digest, pow.bits)) return false;
    return this.options.claimOnce(pow.nonce, now);
  }
}
