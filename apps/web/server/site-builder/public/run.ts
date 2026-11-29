import type { ImportStage } from "@churchy/contracts";
import { z } from "zod";
import type { SiteDraft } from "../draft-schema";
import { buildDraft, type BuildDeps, type RunBudget } from "../pipeline";
import type { BotCheck } from "./bot-check";
import type { PublicBuildConfig } from "./config";
import type { QuotaStore } from "./quota";
import { roundUsd } from "./quota";
import type { PublicDraftStore } from "./store";
import { hashDraftToken, hashIp, newDraftToken, utcDay } from "./token";
import { validatePublicUrl } from "./url";

/**
 * One anonymous build: validate -> bot check -> quota reservation -> crawl and plan with the tight
 * public caps -> store the draft under an unguessable token. Failures carry a generic code only; no
 * URL, text or address is logged or returned. Pure orchestration: everything environmental is injected.
 */

/** What the visitor ticked (the statement is recorded with the draft, in English like the code). */
export const PUBLIC_ATTESTATION_STATEMENT =
  "The visitor attested that this is their church's website or that they are authorised to use its content.";

export type PublicFailCode =
  | "invalid_request"
  | "no_attestation"
  | "invalid_url"
  | "bot_check"
  | "rate_limited"
  | "busy"
  | "unavailable"
  | "robots_blocked"
  | "unreachable"
  | "error";

export type PublicEvent =
  | { type: "stage"; stage: ImportStage; status: "started" | "completed"; count?: number }
  | { type: "draft"; token: string; expiresAt: string }
  | { type: "failed"; code: PublicFailCode };

export interface PublicAuditEntry {
  readonly action: "site_builder.public_build";
  readonly entityId: string;
  readonly ipHash: string;
  readonly diff: Record<string, unknown>;
}

export interface PublicRunDeps {
  readonly config: PublicBuildConfig;
  readonly secret: string;
  readonly quota: QuotaStore;
  readonly botCheck: BotCheck;
  readonly store: PublicDraftStore;
  readonly audit: (entry: PublicAuditEntry) => Promise<void>;
  /** The fetcher and planner for the (already validated) start URL. */
  readonly buildDepsFor: (
    startUrl: string,
    signal: AbortSignal,
  ) => Omit<BuildDeps, "onProgress"> | null;
  /** Demo mode crawls the fixture site whatever was typed. */
  readonly startUrlFor?: (typed: string) => string;
  readonly now?: () => Date;
  readonly signal?: AbortSignal;
}

const BodySchema = z.object({
  url: z.string().max(2000),
  attested: z.unknown().optional(),
  proof: z.unknown().optional(),
});

export function publicBudget(config: PublicBuildConfig): RunBudget {
  return {
    maxInputTokens: config.maxInputTokens,
    maxOutputTokens: 16_000,
    maxCostUsd: config.maxCostUsd,
  };
}

export async function runPublicBuild(
  input: { body: unknown; ip: string },
  deps: PublicRunDeps,
  emit: (e: PublicEvent) => void,
): Promise<void> {
  const fail = (code: PublicFailCode) => emit({ type: "failed", code });
  const now = deps.now ?? (() => new Date());
  const { config } = deps;

  const body = BodySchema.safeParse(input.body);
  if (!body.success) return fail("invalid_request");
  if (body.data.attested !== true) return fail("no_attestation");
  const url = validatePublicUrl(body.data.url);
  if (!url) return fail("invalid_url");
  if (!(await deps.botCheck.verify(body.data.proof, now()))) return fail("bot_check");

  const started = now();
  const day = utcDay(started);
  const ipHash = hashIp(input.ip, deps.secret, day);
  const reserved = await deps.quota.reserve({
    day,
    ipHash,
    ipLimit: config.perIpPerDay,
    activeMs: config.maxWallMs + 15_000,
    now: started,
    budgetUsd: config.dailyBudgetUsd,
    reserveUsd: config.maxCostUsd,
  });
  if (reserved === "ip_limit") return fail("rate_limited");
  if (reserved === "busy") return fail("busy");
  if (reserved === "budget") return fail("unavailable");

  let actualUsd: number = config.maxCostUsd;
  try {
    const wall = AbortSignal.timeout(config.maxWallMs);
    const signal = deps.signal ? AbortSignal.any([wall, deps.signal]) : wall;
    const startUrl = deps.startUrlFor ? deps.startUrlFor(url.startUrl) : url.startUrl;
    const buildDeps = deps.buildDepsFor(startUrl, signal);
    if (!buildDeps) {
      actualUsd = 0;
      return fail("unavailable");
    }
    const result = await buildDraft(
      {
        startUrl,
        operatorId: "public",
        consent: true,
        consentStatement: PUBLIC_ATTESTATION_STATEMENT,
        publicMeta: { attestedAt: started.toISOString(), host: url.host, ipHash },
        now: started,
      },
      {
        ...buildDeps,
        budget: publicBudget(config),
        signal,
        onProgress: (e) => emit({ type: "stage", ...e }),
      },
    );
    if (!result.ok) {
      // Failures before any model call cost nothing.
      if (result.code === "robots_blocked" || result.code === "unreachable") {
        actualUsd = 0;
        return fail(result.code);
      }
      // Diagnostics only: a fixed code and reason, never URLs, page text or IPs.
      console.error("site_builder.public_build_failed", {
        code: result.code,
        detail: result.detail,
      });
      return fail("error");
    }
    const draft: SiteDraft = result.draft;
    actualUsd = draft.meta.usage.costUsd;
    const token = newDraftToken();
    const stored = await deps.store.create(draft, { tokenHash: hashDraftToken(token), ipHash });
    await deps
      .audit({
        action: "site_builder.public_build",
        entityId: stored.id,
        ipHash,
        diff: {
          host: url.host,
          attested: true,
          attestedAt: started.toISOString(),
          pages: draft.pages.length,
          posts: draft.posts.length,
          images: draft.images.length,
          costUsd: draft.meta.usage.costUsd,
          warnings: draft.warnings.length,
        },
      })
      .catch(() => undefined);
    emit({ type: "draft", token, expiresAt: draft.meta.expiresAt });
  } catch (error) {
    // Diagnostics only: the error class and a short error code (e.g. a Postgres SQLSTATE), no message.
    const code = (error as { code?: unknown } | null)?.code;
    console.error("site_builder.public_build_exception", {
      name: error instanceof Error ? error.name : typeof error,
      code: typeof code === "string" && code.length <= 12 ? code : undefined,
    });
    fail("error");
  } finally {
    await deps.quota
      .settle({ day, ipHash, reservedUsd: config.maxCostUsd, actualUsd: roundUsd(actualUsd) })
      .catch(() => undefined);
  }
}
