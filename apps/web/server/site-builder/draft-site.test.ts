// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ANONYMOUS_ACTOR } from "@churchy/contracts";
import { draftSiteRepositories } from "@/server/data-adapters";
import { entitlements } from "@/lib/plans/entitlements";
import type { SiteDraft } from "./draft-schema";
import {
  DRAFT_IMAGE_STORAGE_KEY,
  DRAFT_TENANT_ID,
  draftToSiteContent,
  safeExternalUrl,
  sanitizeRichText,
} from "./draft-site";
import { FIXTURE_ORIGIN, fixturePlan, fixtureTransport } from "./fixtures";
import { FakePlanner } from "./llm";
import { buildDraft } from "./pipeline";
import { SiteFetcher } from "./site-fetcher";

const NOW = new Date("2026-11-29T10:00:00.000Z");
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
type Node = { type: string; [key: string]: unknown };
const doc = (...content: unknown[]) => ({ type: "doc" as const, content: content as Node[] });

function baseDraft(over: Partial<SiteDraft> = {}): SiteDraft {
  return {
    version: 1,
    meta: {
      sourceUrl: "https://pelda.example.hu/",
      createdAt: NOW.toISOString(),
      expiresAt: new Date(NOW.getTime() + 86_400_000).toISOString(),
      operatorId: "op",
      consent: { confirmed: true, statement: "x", at: NOW.toISOString() },
      consentNote: null,
      model: null,
      usage: { pages: 1, images: 0, bytes: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 },
    },
    church: {
      name: { value: "Mintavárosi Egyházközség", confidence: 1, sourceUrl: "https://x.example/" },
      shortName: { value: "Mintaváros", confidence: 1 },
      tagline: "Szeretettel várunk",
      denomination: { value: "ref", confidence: 1 },
      welcome: null,
    },
    theme: { primary: "#7a1f2b", source: "meta" },
    contact: { email: "iroda@pelda.example.hu", phone: "+36 30 000 0001", address: null },
    locations: [],
    serviceTimes: [],
    pages: [],
    posts: [],
    announcements: [],
    images: [],
    warnings: [],
    ...over,
  } as SiteDraft;
}

const item = { sourceUrl: "https://pelda.example.hu/a", include: true };

describe("safeExternalUrl", () => {
  it("keeps http(s), mailto and tel", () => {
    expect(safeExternalUrl("https://pelda.hu/a?b=1")).toBe("https://pelda.hu/a?b=1");
    expect(safeExternalUrl("http://pelda.hu")).toBe("http://pelda.hu/");
    expect(safeExternalUrl("mailto:iroda@pelda.hu")).toBe("mailto:iroda@pelda.hu");
    expect(safeExternalUrl("tel:+3612345678")).toBe("tel:+3612345678");
  });

  it("refuses every other scheme, relative paths, credentials and smuggling", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "java\tscript:alert(1)",
      " javascript:alert(1)",
      "data:text/html,<script>1</script>",
      "vbscript:x",
      "file:///etc/passwd",
      "ftp://pelda.hu/x",
      "/intranet",
      "//evil.example/x",
      "#x",
      "",
      "https://user:pw@pelda.hu/",
      "https://pelda.hu/a b",
      "https://pelda.hu/\\evil",
      `https://pelda.hu/${"a".repeat(2000)}`,
      42,
      null,
      {},
    ]) {
      expect(safeExternalUrl(bad), String(bad)).toBeNull();
    }
  });
});

describe("sanitizeRichText", () => {
  it("keeps the supported nodes and marks", () => {
    const out = sanitizeRichText(
      doc(
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Cím" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Fontos", marks: [{ type: "bold" }, { type: "italic" }] },
            {
              type: "text",
              text: "link",
              marks: [{ type: "link", attrs: { href: "https://pelda.hu/" } }],
            },
          ],
        },
        { type: "bulletList", content: [{ type: "listItem", content: [para("egy")] }] },
      ),
    );
    expect(out.content.map((n) => n["type"])).toEqual(["heading", "paragraph", "bulletList"]);
    expect(JSON.stringify(out)).toContain('"href":"https://pelda.hu/"');
  });

  it("drops scripts, images, embeds, raw html and event handlers; keeps their text", () => {
    const out = sanitizeRichText(
      doc(
        { type: "image", attrs: { src: "https://evil.example/x.png", alt: "x" } },
        { type: "embed", attrs: { url: "https://evil.example" } },
        { type: "script", content: [{ type: "text", text: "alert(1)" }] },
        {
          type: "paragraph",
          attrs: { onclick: "alert(1)", style: "x" },
          content: [
            { type: "text", text: "<script>alert(1)</script>" },
            { type: "image", attrs: { src: "https://evil.example/y.png" } },
            { type: "text", text: "böngésző", marks: [{ type: "highlight" }, { type: "bold" }] },
          ],
        },
      ),
    );
    const json = JSON.stringify(out);
    expect(json).not.toMatch(/evil\.example|onclick|style|"image"|"embed"|"script"/);
    // Text is data: the angle brackets stay text (React escapes them).
    expect(json).toContain("<script>alert(1)</script>");
    expect(json).toContain("böngésző");
  });

  it("unwraps unsafe links but keeps their text", () => {
    const out = sanitizeRichText(
      doc({
        type: "paragraph",
        content: [
          { type: "text", text: "a", marks: [{ type: "link", attrs: { href: "javascript:x" } }] },
          { type: "text", text: "b", marks: [{ type: "link", attrs: { href: "/intranet" } }] },
          {
            type: "text",
            text: "c",
            marks: [{ type: "link", attrs: { href: "data:text/html,x" } }],
          },
          { type: "text", text: "d", marks: [{ type: "link", attrs: {} }] },
        ],
      }),
    );
    const json = JSON.stringify(out);
    expect(json).not.toMatch(/javascript|admin|data:|"link"/);
    for (const t of ["a", "b", "c", "d"]) expect(json).toContain(`"text":"${t}"`);
  });

  it("survives odd values and bounds hostile input", () => {
    expect(sanitizeRichText(null)).toEqual({ type: "doc", content: [] });
    expect(sanitizeRichText("<p>x</p>")).toEqual({ type: "doc", content: [] });
    expect(sanitizeRichText({ type: "doc", content: "x" })).toEqual({ type: "doc", content: [] });
    expect(sanitizeRichText(doc(null, 5, "x", [], { type: 3 }))).toEqual({
      type: "doc",
      content: [],
    });
    // Deep nesting is cut, not recursed into without limit.
    let deep: unknown = para("tető");
    for (let i = 0; i < 500; i++) deep = { type: "blockquote", content: [deep] };
    expect(() => sanitizeRichText(doc(deep))).not.toThrow();
    // Wide documents are capped in size.
    const many = Array.from({ length: 20_000 }, (_, i) => para(`sor ${i}`));
    expect(JSON.stringify(sanitizeRichText(doc(...many))).length).toBeLessThan(600_000);
    const long = sanitizeRichText(doc(para("a".repeat(500_000))));
    expect(JSON.stringify(long).length).toBeLessThan(25_000);
    // Heading levels and list starts are clamped.
    const h = sanitizeRichText(
      doc({ type: "heading", attrs: { level: 99 }, content: [{ type: "text", text: "x" }] }),
    );
    expect(h.content[0]).toMatchObject({ attrs: { level: 2 } });
  });
});

describe("draftToSiteContent", () => {
  it("converts every kind of item into the public site's data", () => {
    const draft = baseDraft({
      locations: [
        {
          id: "loc-1",
          ...item,
          name: "Fő templom",
          kind: "templom",
          address: { postalCode: "1234", city: "Mintaváros", line1: "Példa utca 5.", line2: null },
          confidence: 1,
        },
      ],
      serviceTimes: [
        {
          id: "st-1",
          ...item,
          label: "Istentisztelet",
          weekday: 7,
          time: "10:00",
          location: "loc-1",
          confidence: 1,
        },
      ],
      pages: [
        {
          id: "p-1",
          ...item,
          slug: "rolunk",
          title: "Rólunk",
          kind: "page",
          riteKey: null,
          blocks: [
            { type: "heading", text: "Közösségünk", level: 2 },
            { type: "text", content: doc(para("Szeretettel várunk.")) },
            { type: "quote", text: "Jöjjetek hozzám", source: "Máté 11" },
            { type: "image", imageId: "img-1", caption: "A templom" },
          ],
        },
        {
          id: "p-2",
          ...item,
          slug: "keresztelo",
          title: "Keresztelő",
          kind: "rite",
          riteKey: "keresztelo",
          blocks: [{ type: "text", content: doc(para("Keresztelő megbeszélés szerint.")) }],
        },
      ],
      posts: [
        {
          id: "n-1",
          ...item,
          slug: "majus",
          title: "Májusi ünnep",
          lead: "Ünnep lesz.",
          body: doc(para("Mindenkit várunk.")),
          publishedAt: "2026-05-01",
        },
      ],
      announcements: [
        { id: "a-1", ...item, weekSunday: "2026-11-22", body: doc(para("Hirdetés.")) },
      ],
      images: [
        {
          id: "img-1",
          sourceUrl: "https://pelda.example.hu/img/templom.jpg",
          pageUrls: [],
          alt: "A templom",
          role: "content",
          width: 800,
          height: 600,
          include: true,
          offsite: false,
          mayShowPeople: false,
        },
      ],
    });
    const site = draftToSiteContent(draft, NOW);
    expect(site.tenant).toMatchObject({
      id: DRAFT_TENANT_ID,
      name: "Mintavárosi Egyházközség",
      denomination: "ref",
      planKey: "teljes",
    });
    expect(site.tenant.siteConfig.theme?.colors?.primary).toBe("#7a1f2b");
    expect(site.tenant.siteConfig.contact).toMatchObject({ email: "iroda@pelda.example.hu" });
    expect(site.tenant.siteConfig.modules).toMatchObject({
      news: true,
      announcements: true,
      schedule: true,
      locations: true,
      events: false,
      giving: false,
      staff: false,
    });
    expect(site.locations.map((l) => l.name)).toEqual(["Fő templom"]);
    expect(site.serviceRules).toHaveLength(1);
    expect(site.serviceRules[0]).toMatchObject({
      weekday: 7,
      time: "10:00",
      locationId: site.locations[0]!.id,
    });
    expect(site.schedulePeriods).toHaveLength(1);
    expect(site.pages.map((p) => p.slug)).toEqual(["rolunk", "keresztelo"]);
    expect(site.pages[1]!.riteKey).toBe("keresztelo");
    expect(site.pages[0]!.blocks.map((b) => b.type)).toEqual(["heading", "text", "quote", "image"]);
    expect(site.posts[0]).toMatchObject({ slug: "majus", status: "published" });
    expect(site.posts[0]!.publishedAt).toBe("2026-05-01T08:00:00.000Z");
    expect(site.announcements[0]).toMatchObject({ weekSunday: "2026-11-22", status: "published" });
    expect(site.sourceHost).toBe("pelda.example.hu");
    // Images: a placeholder row that can never be served, carrying only the alt text.
    expect(site.media).toHaveLength(1);
    expect(site.media[0]).toMatchObject({ storageKey: DRAFT_IMAGE_STORAGE_KEY, alt: "A templom" });
    expect(JSON.stringify(site)).not.toContain("templom.jpg");
  });

  it("works without a schedule, posts, announcements, locations or pages", () => {
    const site = draftToSiteContent(baseDraft(), NOW);
    expect(site.serviceRules).toEqual([]);
    expect(site.schedulePeriods).toEqual([]);
    expect(site.locations).toEqual([]);
    expect(site.pages).toEqual([]);
    expect(site.posts).toEqual([]);
    expect(site.announcements).toEqual([]);
    expect(site.tenant.siteConfig.modules).toMatchObject({
      news: false,
      announcements: false,
      schedule: false,
      locations: false,
      rites: false,
    });
  });

  it("leaves out what the review switched off", () => {
    const draft = baseDraft({
      pages: [
        {
          id: "p",
          ...item,
          include: false,
          slug: "x",
          title: "X",
          kind: "page",
          riteKey: null,
          blocks: [],
        },
      ],
      posts: [
        {
          id: "n",
          ...item,
          include: false,
          slug: "x",
          title: "X",
          lead: "",
          body: doc(para("x")),
          publishedAt: null,
        },
      ],
      serviceTimes: [
        {
          id: "s",
          ...item,
          include: false,
          label: "Mise",
          weekday: 7,
          time: "10:00",
          location: null,
          confidence: 1,
        },
      ],
    });
    const site = draftToSiteContent(draft, NOW);
    expect(site.pages).toEqual([]);
    expect(site.posts).toEqual([]);
    expect(site.serviceRules).toEqual([]);
  });

  it("puts rules on a location named after the church when there is none", () => {
    const site = draftToSiteContent(
      baseDraft({
        serviceTimes: [
          {
            id: "s",
            ...item,
            label: "Istentisztelet",
            weekday: 7,
            time: "10:00",
            location: null,
            confidence: 1,
          },
        ],
      }),
      NOW,
    );
    expect(site.locations).toHaveLength(1);
    expect(site.serviceRules[0]!.locationId).toBe(site.locations[0]!.id);
  });

  it("neutralises hostile page and post content", () => {
    const hostile = doc(
      { type: "image", attrs: { src: "https://evil.example/track.png" } },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "kattints",
            marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
          },
          { type: "text", text: "<img src=x onerror=alert(1)>" },
        ],
      },
    );
    const draft = baseDraft({
      pages: [
        {
          id: "p",
          ...item,
          slug: "kapcsolat", // collides with a route of the site
          title: "<script>alert(1)</script>",
          kind: "page",
          riteKey: "nincs-ilyen",
          blocks: [
            { type: "text", content: hostile },
            { type: "image", imageId: "img-ismeretlen", caption: null },
            { type: "text", content: doc({ type: "script" }) },
          ],
        },
      ],
      posts: [
        {
          id: "n",
          ...item,
          slug: "x",
          title: "Hír",
          lead: "l".repeat(600),
          body: hostile,
          publishedAt: "2099-01-01",
        },
      ],
    });
    const site = draftToSiteContent(draft, NOW);
    const json = JSON.stringify(site);
    expect(json).not.toMatch(/evil\.example|javascript:/);
    // Reserved slug, unknown rite key, unknown image and empty text blocks are all neutralised.
    expect(site.pages[0]!.slug).not.toBe("kapcsolat");
    expect(site.pages[0]!.riteKey).toBeNull();
    expect(site.pages[0]!.blocks.map((b) => b.type)).toEqual(["text"]);
    // A future publication date never hides the post.
    expect(new Date(site.posts[0]!.publishedAt!).getTime()).toBeLessThan(NOW.getTime());
  });

  it("copes with odd and oversized values without throwing", () => {
    const draft = baseDraft({
      posts: [
        {
          id: "n1",
          ...item,
          slug: "a",
          title: "A",
          lead: "",
          body: doc(para("x")),
          publishedAt: "nem dátum",
        },
        {
          id: "n2",
          ...item,
          slug: "a",
          title: "A",
          lead: "",
          body: doc(para("x")),
          publishedAt: "2026-02-31",
        },
        { id: "n3", ...item, slug: "a", title: "   ", lead: "", body: doc(), publishedAt: null },
      ],
      announcements: [
        { id: "a1", ...item, weekSunday: "2026-02-31", body: doc(para("x")) },
        { id: "a2", ...item, weekSunday: "2026-11-24", body: doc(para("kedd")) },
        { id: "a3", ...item, weekSunday: "2026-11-24", body: doc(para("kedd újra")) },
        { id: "a4", ...item, weekSunday: "2026-11-29", body: doc() },
      ],
      serviceTimes: [
        {
          id: "s",
          ...item,
          label: "x".repeat(400),
          weekday: 9,
          time: "25:99",
          location: "nincs",
          confidence: 1,
        },
      ],
    });
    const site = draftToSiteContent(draft, NOW);
    // Unique slugs, valid dates, the Sunday of a weekday date, one announcement per week.
    expect(new Set(site.posts.map((p) => p.slug)).size).toBe(site.posts.length);
    expect(site.posts.length).toBe(2);
    expect(site.announcements.map((a) => a.weekSunday)).toEqual(["2026-11-29"]);
    expect(site.serviceRules).toEqual([]);
  });

  it("converts the full fixture draft of the demo builder", async () => {
    const fetcher = new SiteFetcher(`${FIXTURE_ORIGIN}/`, {
      limits: { minDelayMs: 0 },
      sleep: async () => {},
      transport: fixtureTransport(),
    });
    const res = await buildDraft(
      { startUrl: `${FIXTURE_ORIGIN}/`, operatorId: "op", consent: true },
      { fetcher, planner: new FakePlanner(fixturePlan) },
    );
    if (!res.ok) throw new Error("build failed");
    const site = draftToSiteContent(res.draft, NOW);
    expect(site.tenant.name).toBe(res.draft.church.name.value);
    expect(site.pages.length).toBeGreaterThan(0);
    expect(site.serviceRules.length).toBe(2);
    // No external image reference survives anywhere.
    expect(JSON.stringify(site)).not.toMatch(/https?:\/\/[^"]*\.(jpg|png|webp)/);
  });
});

describe("the repositories over a converted site", () => {
  const draft = baseDraft({
    locations: [
      { id: "loc-1", ...item, name: "Fő templom", kind: "templom", address: null, confidence: 1 },
    ],
    serviceTimes: [
      {
        id: "s",
        ...item,
        label: "Istentisztelet",
        weekday: 7,
        time: "10:00",
        location: "loc-1",
        confidence: 1,
      },
    ],
    pages: [
      {
        id: "p",
        ...item,
        slug: "rolunk",
        title: "Rólunk",
        kind: "page",
        riteKey: null,
        blocks: [{ type: "text", content: doc(para("Szia")) }],
      },
    ],
    posts: [
      {
        id: "n",
        ...item,
        slug: "majus",
        title: "Május",
        lead: "l",
        body: doc(para("x")),
        publishedAt: "2026-05-01",
      },
    ],
  });
  const ctx = { tenantId: DRAFT_TENANT_ID, actor: ANONYMOUS_ACTOR };

  it("answers the public reads the site makes, for its own virtual church only", async () => {
    const repos = draftSiteRepositories(draftToSiteContent(draft));
    expect((await repos.tenants.current(ctx))?.name).toBe("Mintavárosi Egyházközség");
    expect((await repos.pages.getBySlug(ctx, "rolunk"))?.title).toBe("Rólunk");
    expect((await repos.pages.listPublished(ctx)).map((p) => p.slug)).toEqual(["rolunk"]);
    expect((await repos.news.listPublished(ctx, { page: 1, pageSize: 10 })).items).toHaveLength(1);
    expect((await repos.locations.list(ctx)).map((l) => l.name)).toEqual(["Fő templom"]);
    const data = await repos.schedule.getScheduleData(ctx);
    expect(data.rules).toHaveLength(1);
    expect(
      entitlements(await repos.billing.getEntitlementSources(ctx)).modules.length,
    ).toBeGreaterThan(5);
    // Nothing of the demo churches is in there.
    expect(
      await repos.pages.getBySlug({ ...ctx, tenantId: "t-szent-tivadar" }, "rolunk"),
    ).toBeNull();
  });

  it("builds a store once per converted site", () => {
    const content = draftToSiteContent(draft);
    expect(draftSiteRepositories(content)).toBe(draftSiteRepositories(content));
    expect(draftSiteRepositories(draftToSiteContent(draft))).not.toBe(
      draftSiteRepositories(content),
    );
  });
});
