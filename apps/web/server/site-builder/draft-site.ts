import {
  AnnouncementSchema,
  LocationSchema,
  MediaSchema,
  PageSchema,
  PostSchema,
  SchedulePeriodSchema,
  ServiceRuleSchema,
  SiteConfigOverridesSchema,
  TenantSchema,
  type Announcement,
  type Location,
  type Media,
  type Page,
  type PageBlock,
  type Post,
  type RichText,
  type SchedulePeriod,
  type ServiceRule,
  type Tenant,
} from "@churchy/contracts";
import { slugify } from "@churchy/hu";
import { effectiveConfig, getPreset, PLATFORM_DEFAULTS } from "@churchy/presets";
import type { DraftBlock, SiteDraft } from "./draft-schema";
import { serviceTypeKey } from "./apply-new";
import { sundayOnOrAfter, uniqueSlug, validIsoDate } from "./map";

/**
 * The generated demo website (SDD ADR-21 note): converts a `SiteDraft` into the in-memory data
 * shape the public site reads (the same entities the mock adapter's seed produces for a church),
 * so the normal public routes render it. Pure and defensive: the draft's texts come from a
 * third-party website, so nothing here throws on odd values; an item that does not fit the model
 * is dropped, rich text goes through {@link sanitizeRichText}, links through {@link safeExternalUrl},
 * and images are never carried over (only neutral placeholders that name the alt text).
 */

/** The id of the one (virtual) church of a generated site; never a database tenant. */
export const DRAFT_TENANT_ID = "draft-site";

/** Page slugs that already belong to a route of the church site. */
const RESERVED_SLUGS = [
  "hirek",
  "esemenyek",
  "kapcsolat",
  "templomaink",
  "adatkezeles",
  "impresszum",
  "site-home",
  "term",
  "api",
  "admin",
  "belepes",
  "munkater",
  "egyhazmegye",
];

/** Where a placeholder media row points: not a servable asset, so no image can ever load from it. */
export const DRAFT_IMAGE_STORAGE_KEY = "draft/placeholder";

export interface DraftSiteContent {
  tenant: Tenant;
  locations: Location[];
  schedulePeriods: SchedulePeriod[];
  serviceRules: ServiceRule[];
  announcements: Announcement[];
  posts: Post[];
  pages: Page[];
  /** Image placeholders (alt text only), referenced by the image blocks of the pages. */
  media: Media[];
  /** Host of the crawled website, shown as plain text in the banner. */
  sourceHost: string | null;
}

// ---------------------------------------------------------------------------------------------
// Link and rich-text sanitising
// ---------------------------------------------------------------------------------------------

const EXTERNAL_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

/**
 * A link a generated site may render: absolute `http(s):`, `mailto:` or `tel:` only (no relative
 * paths: they would point into Churchy, not into the source site), no credentials, no whitespace
 * or control characters, at most 2000 characters. Returns the normalised URL, or null.
 */
export function safeExternalUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  // eslint-disable-next-line no-control-regex
  if (raw === "" || raw.length > 2000 || /[\u0000- \u007f-\u009f\\]/.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!EXTERNAL_PROTOCOLS.has(url.protocol)) return null;
  if ((url.protocol === "http:" || url.protocol === "https:") && url.hostname === "") return null;
  if (url.username !== "" || url.password !== "") return null;
  return url.href;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  v !== null && typeof v === "object" && !Array.isArray(v);

/** Caps that keep a hostile document from costing more than a normal page. */
const MAX_DEPTH = 8;
const MAX_NODES = 4000;
const MAX_TEXT = 20_000;

const BLOCK_NODES = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
]);

/**
 * Tiptap JSON reduced to what a generated site shows: paragraphs, h2-h4 headings, lists, quotes,
 * hard breaks, rules and text with bold / italic / link marks. Everything else (images, embeds,
 * unknown nodes and marks, `data:`/`javascript:` links, relative links) is dropped: unknown nodes
 * keep their text children, a bad link keeps its text. The result is always a valid `RichText`.
 */
export function sanitizeRichText(input: unknown): RichText {
  const budget = { nodes: 0, text: 0 };

  const marksOf = (value: unknown): Json[] => {
    if (!Array.isArray(value)) return [];
    const out: Json[] = [];
    for (const m of value) {
      if (!isObject(m)) continue;
      if (m["type"] === "bold" || m["type"] === "italic") out.push({ type: m["type"] });
      else if (m["type"] === "link") {
        const href = isObject(m["attrs"]) ? safeExternalUrl(m["attrs"]["href"]) : null;
        if (href !== null) out.push({ type: "link", attrs: { href } });
      }
    }
    return out;
  };

  const walk = (node: unknown, depth: number): Json[] => {
    if (!isObject(node) || depth > MAX_DEPTH || budget.nodes >= MAX_NODES) return [];
    budget.nodes++;
    const type = node["type"];
    const children = (): Json[] =>
      Array.isArray(node["content"]) ? node["content"].flatMap((c) => walk(c, depth + 1)) : [];
    if (type === "text") {
      if (typeof node["text"] !== "string" || node["text"] === "") return [];
      const text = node["text"].slice(0, Math.max(0, MAX_TEXT - budget.text));
      budget.text += text.length;
      if (text === "") return [];
      const marks = marksOf(node["marks"]);
      return [{ type: "text", text, ...(marks.length > 0 ? { marks } : {}) }];
    }
    if (type === "hardBreak" || type === "horizontalRule") return [{ type }];
    if (type === "heading") {
      const level = isObject(node["attrs"]) ? Number(node["attrs"]["level"]) : 2;
      const content = children();
      if (content.length === 0) return [];
      return [
        {
          type: "heading",
          attrs: { level: level === 3 || level === 4 ? level : 2 },
          content,
        },
      ];
    }
    if (typeof type === "string" && BLOCK_NODES.has(type)) {
      const content = children();
      if (content.length === 0) return [];
      const attrs =
        type === "orderedList" &&
        isObject(node["attrs"]) &&
        Number.isInteger(node["attrs"]["start"])
          ? { attrs: { start: Math.min(Math.max(Number(node["attrs"]["start"]), 1), 9999) } }
          : {};
      return [{ type, ...attrs, content }];
    }
    // Images, embeds and anything unknown: not representable. Keep nothing but nested text.
    return type === "image" || type === "embed" || type === "iframe" ? [] : children();
  };

  const root = isObject(input) && Array.isArray(input["content"]) ? input["content"] : [];
  return { type: "doc", content: root.flatMap((n) => walk(n, 0)) as RichText["content"] };
}

const hasText = (doc: RichText): boolean => JSON.stringify(doc.content).includes('"text"');

// ---------------------------------------------------------------------------------------------
// Conversion
// ---------------------------------------------------------------------------------------------

const ACCESSIBILITY = {
  wheelchair: false,
  accessibleToilet: false,
  hearingLoop: false,
  parking: false,
  note: null,
};

const clip = (s: string, max: number): string => s.trim().slice(0, max).trim();

/** ISO instant from a draft date (`2026-05-01` or a full instant), never later than `now`. */
function instantOf(raw: string | null, now: Date, fallbackDaysAgo: number): string {
  const day = raw ? validIsoDate(raw) : null;
  const fallback = new Date(now.getTime() - (fallbackDaysAgo + 1) * 86_400_000);
  if (day === null) return fallback.toISOString();
  const at = new Date(`${day}T08:00:00.000Z`);
  return (at.getTime() > now.getTime() - 60_000 ? fallback : at).toISOString();
}

function sourceHostOf(url: string): string | null {
  try {
    const host = new URL(url).hostname;
    return host === "" ? null : host.slice(0, 120);
  } catch {
    return null;
  }
}

function toPageBlocks(blocks: readonly DraftBlock[], imageIds: ReadonlySet<string>): PageBlock[] {
  const out: PageBlock[] = [];
  for (const b of blocks) {
    if (b.type === "heading") {
      const text = clip(b.text, 500);
      if (text !== "") out.push({ type: "heading", text, level: b.level === 3 ? 3 : 2 });
    } else if (b.type === "text") {
      const content = sanitizeRichText(b.content);
      if (hasText(content)) out.push({ type: "text", content });
    } else if (b.type === "quote") {
      const text = clip(b.text, 1000);
      if (text !== "")
        out.push({ type: "quote", text, source: b.source ? clip(b.source, 200) : null });
    } else if (b.type === "image" && imageIds.has(b.imageId)) {
      out.push({
        type: "image",
        mediaId: mediaIdOf(b.imageId),
        caption: b.caption ? clip(b.caption, 300) || null : null,
      });
    }
  }
  return out;
}

const mediaIdOf = (draftImageId: string): string => `draft-img-${slugify(draftImageId) || "x"}`;

/**
 * The public-site data of a draft. Items the reviewer switched off (`include: false`) are left
 * out, exactly like an apply. Missing parts (no schedule, no posts, ...) simply produce empty
 * collections and switch their module off.
 */
export function draftToSiteContent(draft: SiteDraft, now: Date = new Date()): DraftSiteContent {
  const stamp = now.toISOString();
  const tenantId = DRAFT_TENANT_ID;
  const denomination = draft.church.denomination.value;
  const included = <T extends { include: boolean }>(items: readonly T[]): T[] =>
    items.filter((i) => i.include);

  // --- images: placeholders only -------------------------------------------------------------
  const media: Media[] = [];
  const imageIds = new Set<string>();
  for (const img of included(draft.images)) {
    const alt = clip(img.alt, 300);
    const row = MediaSchema.safeParse({
      id: mediaIdOf(img.id),
      tenantId,
      kind: "image",
      filename: "kep.placeholder",
      mimeType: "image/webp",
      storageKey: DRAFT_IMAGE_STORAGE_KEY,
      variants: [],
      width: null,
      height: null,
      bytes: 0,
      alt: alt === "" ? null : alt,
      decorative: alt === "",
      caption: null,
      peopleConsent: false,
      visibility: "public",
      uploadedBy: null,
      createdAt: stamp,
    });
    if (row.success && !imageIds.has(img.id)) {
      media.push(row.data);
      imageIds.add(img.id);
    }
  }

  // --- config (terminology, rites and modules need the preset) ---------------------------------
  const preset = effectiveConfig({ name: draft.church.name.value, denomination });
  const reservedSlugs = new Set<string>([
    ...RESERVED_SLUGS,
    // The section routes of the church (`/miserend`, `/hirek`, ...); the about page is a page.
    ...Object.entries(preset.terminology)
      .filter(([key]) => key !== "aboutPage")
      .map(([, t]) => t.slug),
  ]);
  const riteKeys = new Set(getPreset(denomination).rites.map((r) => r.key));

  // --- locations ---------------------------------------------------------------------------------
  const locSlugs = new Set<string>();
  const locationIds = new Map<string, string>();
  const locations: Location[] = [];
  for (const l of included(draft.locations)) {
    const id = `draft-loc-${locations.length + 1}`;
    const parsed = LocationSchema.safeParse({
      id,
      tenantId,
      name: clip(l.name, 500),
      slug: uniqueSlug("", l.name, locSlugs),
      kind: l.kind,
      address: l.address,
      geo: null,
      openingHours: { weekly: [], exceptions: [] },
      accessibility: ACCESSIBILITY,
      photoMediaId: null,
      sort: locations.length,
      createdAt: stamp,
      updatedAt: stamp,
    });
    if (!parsed.success) continue;
    locations.push(parsed.data);
    locationIds.set(l.id, id);
  }

  // --- schedule ------------------------------------------------------------------------------------
  const periods: SchedulePeriod[] = [];
  const rules: ServiceRule[] = [];
  const times = included(draft.serviceTimes);
  if (times.length > 0) {
    // Service rules need a place: the first location, or one named after the church.
    let fallbackId = locations[0]?.id ?? null;
    if (fallbackId === null) {
      const parsed = LocationSchema.safeParse({
        id: "draft-loc-0",
        tenantId,
        name: clip(draft.church.shortName.value, 500),
        slug: uniqueSlug("", draft.church.shortName.value, locSlugs),
        kind: "templom",
        address: draft.contact.address,
        geo: null,
        openingHours: { weekly: [], exceptions: [] },
        accessibility: ACCESSIBILITY,
        photoMediaId: null,
        sort: 0,
        createdAt: stamp,
        updatedAt: stamp,
      });
      if (parsed.success) {
        locations.push(parsed.data);
        fallbackId = parsed.data.id;
      }
    }
    const period = SchedulePeriodSchema.safeParse({
      id: "draft-period",
      tenantId,
      name: "Alap",
      validFrom: null,
      validTo: null,
      yearly: false,
      priority: 0,
    });
    if (period.success && fallbackId !== null) {
      periods.push(period.data);
      for (const s of times) {
        const rule = ServiceRuleSchema.safeParse({
          id: `draft-rule-${rules.length + 1}`,
          tenantId,
          periodId: period.data.id,
          locationId: (s.location ? locationIds.get(s.location) : undefined) ?? fallbackId,
          weekday: s.weekday,
          nthWeek: null,
          time: s.time,
          durationMin: 60,
          serviceType: serviceTypeKey(s.label, draft),
          language: "hu",
          title: clip(s.label, 200) || null,
          note: null,
          livestream: false,
        });
        if (rule.success) rules.push(rule.data);
      }
    }
  }

  // --- pages ---------------------------------------------------------------------------------------
  const pageSlugs = new Set<string>(reservedSlugs);
  const pages: Page[] = [];
  for (const p of included(draft.pages)) {
    const title = clip(p.title, 500);
    if (title === "") continue;
    const slug = uniqueSlug(p.slug, title, pageSlugs);
    const parsed = PageSchema.safeParse({
      id: `draft-page-${pages.length + 1}`,
      tenantId,
      slug,
      title,
      blocks: toPageBlocks(p.blocks, imageIds),
      parentId: null,
      riteKey: p.kind === "rite" && p.riteKey && riteKeys.has(p.riteKey) ? p.riteKey : null,
      seo: { title: title.slice(0, 70), description: null, ogImageMediaId: null },
      sort: pages.length,
      status: "published",
      publishedAt: stamp,
      createdAt: stamp,
      updatedAt: stamp,
    });
    if (parsed.success) pages.push(parsed.data);
  }

  // --- posts ---------------------------------------------------------------------------------------
  const postSlugs = new Set<string>();
  const posts: Post[] = [];
  for (const p of included(draft.posts)) {
    const title = clip(p.title, 500);
    if (title === "") continue;
    const at = instantOf(p.publishedAt, now, posts.length);
    const parsed = PostSchema.safeParse({
      id: `draft-post-${posts.length + 1}`,
      tenantId,
      slug: uniqueSlug(p.slug, title, postSlugs),
      title,
      lead: clip(p.lead, 600),
      body: sanitizeRichText(p.body),
      coverMediaId: null,
      categories: [],
      expiresAt: null,
      status: "published",
      publishedAt: at,
      createdAt: at,
      updatedAt: at,
    });
    if (parsed.success) posts.push(parsed.data);
  }

  // --- announcements -------------------------------------------------------------------------------
  const weeks = new Set<string>();
  const announcements: Announcement[] = [];
  for (const a of included(draft.announcements)) {
    const day = validIsoDate(a.weekSunday);
    if (day === null) continue;
    // The model's date might be a weekday: the announcement belongs to the Sunday on or after it.
    const weekSunday = sundayOnOrAfter(day);
    const body = sanitizeRichText(a.body);
    if (weeks.has(weekSunday) || !hasText(body)) continue;
    weeks.add(weekSunday);
    const at = instantOf(`${weekSunday}`, now, announcements.length);
    const parsed = AnnouncementSchema.safeParse({
      id: `draft-ann-${announcements.length + 1}`,
      tenantId,
      weekSunday,
      body,
      pdfMediaId: null,
      status: "published",
      publishedAt: at,
      createdAt: at,
      updatedAt: at,
    });
    if (parsed.success) announcements.push(parsed.data);
  }

  // --- tenant & site config ---------------------------------------------------------------------------
  const hasRite = pages.some((p) => p.riteKey !== null);
  const siteConfig = SiteConfigOverridesSchema.safeParse({
    identity: {
      name: clip(draft.church.name.value, 500),
      shortName: clip(draft.church.shortName.value, 500),
      ...(draft.church.tagline ? { tagline: clip(draft.church.tagline, 200) } : {}),
    },
    denomination,
    ...(draft.theme.primary
      ? {
          theme: {
            colors: {
              primary: draft.theme.primary,
              secondary: PLATFORM_DEFAULTS.theme.colors.secondary,
            },
          },
        }
      : {}),
    // Only what the draft contains is shown. Forms, giving, events, staff and the like need real
    // data and a real church, so they are off in a generated demo site.
    modules: {
      news: posts.length > 0,
      announcements: announcements.length > 0,
      events: false,
      schedule: rules.length > 0,
      locations: locations.length > 0,
      staff: false,
      rites: hasRite,
      groups: false,
      gallery: false,
      documents: false,
      giving: false,
      onlineGiving: false,
      search: false,
      liturgicalCalendar: false,
    },
    contact: {
      ...(draft.contact.email ? { email: draft.contact.email } : {}),
      ...(draft.contact.phone ? { phone: draft.contact.phone } : {}),
      ...(draft.contact.address ? { address: draft.contact.address } : {}),
    },
    footer: { showMap: false, links: [] },
  });
  const tenant = TenantSchema.parse({
    id: tenantId,
    slug: "bemutato",
    name: clip(draft.church.name.value, 500),
    denomination,
    status: "active",
    // Contact details that fail the schemas (a draft is validated, but defence in depth) are dropped.
    siteConfig: siteConfig.success
      ? siteConfig.data
      : SiteConfigOverridesSchema.parse({
          identity: { name: clip(draft.church.name.value, 500), shortName: "Egyházközség" },
          denomination,
          modules: { events: false, giving: false, staff: false },
        }),
    // The most complete website plan: modules are decided by the config above, not by a plan.
    planKey: "teljes",
    wsTier: "none",
    organizationId: null,
    launchedAt: stamp,
    createdAt: stamp,
    updatedAt: stamp,
  });

  return {
    tenant,
    locations,
    schedulePeriods: periods,
    serviceRules: rules,
    announcements,
    posts,
    pages,
    media,
    sourceHost: sourceHostOf(draft.meta.sourceUrl),
  };
}
