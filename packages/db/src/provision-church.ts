/**
 * Operator provisioning of ONE real church on the Munkatér-only plan (`db provision-church`).
 *
 * Runs over the schema-owner connection (like `seed-plans`), in one transaction: the `tenants` row
 * (plan `munkater`, a workspace tier, no public site), the owner's `memberships` (role `owner`,
 * workspace role `leader`), their `people` row and the `audit_log` entry. The owner must already
 * exist in Supabase Auth (invited; migration 0032 creates the `profiles` row). Nothing is demo data
 * and nothing is read from church data. Slugs that self-serve signup refuses (e.g. `golgota`) are
 * allowed here because only an operator holding the owner connection can run this.
 *
 * The result is the same state the platform console produces with *Új egyház* + *Csomag*
 * (`changeChurchPlan`); later changes (plan, modules) are made in the console.
 */
import { DenominationSchema, ExternalSiteUrlSchema, WsTierSchema } from "@churchy/contracts";
import { randomUUID } from "node:crypto";

export interface ProvisionQueryable {
  query<R = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<{ rows: R[] }>;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ProvisionChurchInput {
  readonly slug: string;
  readonly name: string;
  readonly denomination: string;
  readonly ownerEmail: string;
  /** Hungarian order, family name first (`Nagy Péter`; titles end with a dot). */
  readonly ownerName: string;
  /** Default `s50`. */
  readonly wsTier?: string;
  /** The church's own website (https only); its public hosts redirect there. */
  readonly externalSiteUrl?: string;
}

/** Validates with the contract schemas; the problems are listed, never the values. */
function validate(raw: ProvisionChurchInput) {
  const problems: string[] = [];
  const slug = raw.slug.trim();
  if (slug.length < 2 || slug.length > 63 || !SLUG.test(slug)) problems.push("slug");
  const name = raw.name.trim();
  if (name.length < 1 || name.length > 120) problems.push("name");
  const denomination = DenominationSchema.safeParse(raw.denomination);
  if (!denomination.success) problems.push("denomination");
  const email = raw.ownerEmail.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) problems.push("ownerEmail");
  const ownerName = raw.ownerName.trim();
  if (ownerName.length < 1 || ownerName.length > 200) problems.push("ownerName");
  const wsTier = WsTierSchema.safeParse(raw.wsTier ?? "s50");
  if (!wsTier.success || wsTier.data === "none") problems.push("wsTier");
  const external =
    raw.externalSiteUrl === undefined
      ? undefined
      : ExternalSiteUrlSchema.safeParse(raw.externalSiteUrl);
  if (external !== undefined && !external.success) problems.push("externalSiteUrl");
  if (problems.length > 0 || !denomination.success || !wsTier.success) {
    return { ok: false as const, problems };
  }
  return {
    ok: true as const,
    value: {
      slug,
      name,
      denomination: denomination.data,
      ownerEmail: email,
      ownerName,
      wsTier: wsTier.data as Exclude<typeof wsTier.data, "none">,
      externalSiteUrl: external?.success ? external.data : undefined,
    },
  };
}

export type ProvisionChurchResult =
  | { readonly ok: true; readonly tenantId: string; readonly slug: string }
  | {
      readonly ok: false;
      readonly reason:
        "invalid" | "slug_taken" | "owner_not_found" | "plan_missing" | "organization_slug";
      readonly detail?: string;
    };

const splitName = (name: string) => {
  const parts = name.trim().split(/\s+/);
  const prefixes: string[] = [];
  while (parts.length > 1 && parts[0]!.endsWith(".")) prefixes.push(parts.shift()!);
  const [family = "", ...given] = parts;
  return { prefix: prefixes.join(" ") || null, family, given: given.join(" ") };
};

/** Call inside a transaction; the caller commits (or rolls back for a dry run). */
export async function provisionChurch(
  tx: ProvisionQueryable,
  rawInput: ProvisionChurchInput,
): Promise<ProvisionChurchResult> {
  const parsed = validate(rawInput);
  if (!parsed.ok) return { ok: false, reason: "invalid", detail: parsed.problems.join(", ") };
  const input = parsed.value;

  const plans = await tx.query<{ key: string }>(
    "select key::text from plans where key in ('munkater', $1)",
    [`ws_${input.wsTier}`],
  );
  if (plans.rows.length < 2) {
    return { ok: false, reason: "plan_missing", detail: "run `db seed-plans` first" };
  }
  if ((await tx.query("select 1 from tenants where slug = $1", [input.slug])).rows.length > 0) {
    return { ok: false, reason: "slug_taken" };
  }
  // `<slug>.churchy.hu` is shared with organization slugs.
  if ((await tx.query("select 1 from organizations where slug = $1", [input.slug])).rows.length) {
    return { ok: false, reason: "organization_slug" };
  }
  const user = await tx.query<{ id: string }>(
    "select id from auth.users where lower(email) = $1 limit 1",
    [input.ownerEmail],
  );
  const ownerId = user.rows[0]?.id;
  if (ownerId === undefined) {
    return { ok: false, reason: "owner_not_found", detail: "invite the owner in Supabase Auth" };
  }

  const tenantId = randomUUID();
  const siteConfig = input.externalSiteUrl ? { externalSiteUrl: input.externalSiteUrl } : {};
  await tx.query(
    `insert into tenants (id, slug, name, denomination, plan_key, status, ws_tier, site_config)
     values ($1, $2, $3, $4::denomination, 'munkater'::plan_key, 'active', $5::ws_tier, $6::jsonb)`,
    [
      tenantId,
      input.slug,
      input.name,
      input.denomination,
      input.wsTier,
      JSON.stringify(siteConfig),
    ],
  );
  // The auth trigger normally made the profile; this covers an owner created before it existed.
  await tx.query(
    `insert into profiles (id, email, name) values ($1, $2, $3) on conflict (id) do nothing`,
    [ownerId, input.ownerEmail, input.ownerName],
  );
  await tx.query(
    `insert into memberships (tenant_id, user_id, role, ws_roles)
     values ($1, $2, 'owner', array['leader']::workspace_role[])`,
    [tenantId, ownerId],
  );
  const name = splitName(input.ownerName);
  await tx.query(
    `insert into people (id, tenant_id, user_id, prefix, family_name, given_name, staff_group, is_public, email)
     values ($1, $2, $3, $4, $5, $6, 'clergy', false, $7)`,
    [randomUUID(), tenantId, ownerId, name.prefix, name.family, name.given, input.ownerEmail],
  );
  // Ids and non-personal facts only.
  await tx.query(
    `insert into audit_log (tenant_id, actor_user_id, action, entity, entity_id, diff)
     values ($1::uuid, $2::uuid, 'tenant.create', 'tenant', $1::uuid, $3::jsonb)`,
    [
      tenantId,
      ownerId,
      JSON.stringify({
        slug: input.slug,
        denomination: input.denomination,
        plan: "munkater",
        wsTier: input.wsTier,
        via: "db-provision-church",
      }),
    ],
  );
  return { ok: true, tenantId, slug: input.slug };
}
