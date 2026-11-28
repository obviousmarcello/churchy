// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { solvePow, type PowChallenge } from "@/lib/site-builder/pow";
import { publicBuilderMode } from "@/server/site-builder-public";
import { isDraftToken } from "@/server/site-builder/public/token";

vi.mock("server-only", () => ({}));

import { GET as challenge } from "../kihivas/route";
import { POST } from "./route";

afterEach(() => vi.unstubAllEnvs());

const post = (body: unknown) =>
  POST(
    new Request("http://localhost/webhely-keszito/epit", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const lines = async (res: Response) =>
  (await res.text())
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as { type: string; code?: string; token?: string });

async function validBody(extra: Record<string, unknown> = {}) {
  const c = (await (await challenge()).json()) as PowChallenge;
  return {
    url: "https://pelda-plebania.hu/",
    attested: true,
    proof: { website: "", pow: { ...c, counter: await solvePow(c) } },
    ...extra,
  };
}
const demoEnv = () => {
  vi.stubEnv("DEMO_MODE", "1");
  vi.stubEnv("SITE_BUILDER_PUBLIC_POW_BITS", "8");
  vi.stubEnv("SITE_BUILDER_PUBLIC_IP_DAILY_LIMIT", "100");
};

describe("public builder mode (kill switch)", () => {
  it("is off by default and without any of the live prerequisites", () => {
    expect(publicBuilderMode({})).toBe("off");
    const live = {
      SITE_BUILDER_PUBLIC_ENABLED: "1",
      DATABASE_URL_PLATFORM: "postgres://x@localhost/db",
      ANTHROPIC_API_KEY: "k",
      SITE_BUILDER_PUBLIC_SECRET: "s".repeat(32),
    };
    expect(publicBuilderMode(live)).toBe("live");
    for (const drop of Object.keys(live)) {
      const env: Record<string, string> = { ...live };
      delete env[drop];
      expect(publicBuilderMode(env), drop).toBe("off");
    }
    expect(publicBuilderMode({ ...live, SITE_BUILDER_PUBLIC_ENABLED: "true" })).toBe("off");
  });

  it("demo mode keeps the fixture path whatever the flag says", () => {
    expect(publicBuilderMode({ DEMO_MODE: "1" })).toBe("demo");
    expect(publicBuilderMode({ DEMO_MODE: "1", SITE_BUILDER_PUBLIC_ENABLED: "0" })).toBe("demo");
  });
});

describe("POST /webhely-keszito/epit", () => {
  it("is unavailable (generic 503) and hands out no challenge when the builder is off", async () => {
    const res = await post(await validBody().catch(() => ({})));
    expect(res.status).toBe(503);
    expect(await lines(res)).toEqual([{ type: "failed", code: "unavailable" }]);
    expect((await challenge()).status).toBe(404);
  });

  it("streams real stage events and a draft token, and sets no cookie anywhere", async () => {
    demoEnv();
    const ch = await challenge();
    expect(ch.headers.get("set-cookie")).toBeNull();
    expect(ch.headers.get("cache-control")).toBe("no-store");
    const res = await post(await validBody());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
    const events = await lines(res);
    const stages = events.filter((e) => e.type === "stage");
    expect(stages.length).toBeGreaterThan(3);
    const end = events[events.length - 1]!;
    expect(end.type).toBe("draft");
    expect(isDraftToken(end.token)).toBe(true);
  });

  it("refuses without attestation or proof, with generic codes and no cookie", async () => {
    demoEnv();
    const noAtt = await post(await validBody({ attested: false }));
    expect(noAtt.status).toBe(200);
    expect(await lines(noAtt)).toEqual([{ type: "failed", code: "no_attestation" }]);
    const noProof = await post({ url: "https://pelda.hu", attested: true });
    expect(await lines(noProof)).toEqual([{ type: "failed", code: "bot_check" }]);
    const garbage = await post("{not json");
    expect(garbage.status).toBe(400);
    expect(await lines(garbage)).toEqual([{ type: "failed", code: "invalid_request" }]);
    const huge = await post("x".repeat(9000));
    expect(await lines(huge)).toEqual([{ type: "failed", code: "invalid_request" }]);
    for (const r of [noAtt, noProof, garbage, huge]) expect(r.headers.get("set-cookie")).toBeNull();
  });

  it("refuses internal addresses before any network access", async () => {
    demoEnv();
    const res = await post(await validBody({ url: "http://169.254.169.254/latest/meta-data" }));
    expect(await lines(res)).toEqual([{ type: "failed", code: "invalid_url" }]);
  });
});
