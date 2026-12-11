import { existsSync, readFileSync } from "node:fs";
import { getTableConfig, isPgEnum, PgTable, type PgColumn } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { MIGRATIONS_FOLDER, readDownMigration, readJournal, splitStatements } from "./migrate";
import * as schema from "./schema";
import { HU_COLLATION } from "./schema/columns";
import {
  HR_TABLES,
  MUSIC_TABLES,
  PLATFORM_ROLE_ACCESS,
  TABLE_SCOPES,
  appGrant,
  tablesWithScope,
} from "./table-scopes";

const tables = (Object.values(schema) as unknown[])
  .filter((v): v is PgTable => v instanceof PgTable)
  .map((t) => getTableConfig(t));
const enums = (Object.values(schema) as unknown[]).filter(isPgEnum);
const byName = new Map(tables.map((t) => [t.name, t]));

/** Column keys are camelCase; the DB name is snake_case (`casing: "snake_case"`). */
const snake = (s: string) => s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);

const column = (table: string, name: string): PgColumn | undefined =>
  byName.get(table)?.columns.find((c) => snake(c.name) === name);

/** True when the table has an index, PK or unique key whose first column is `tenant_id`. */
function tenantIdIsIndexed(table: string): boolean {
  const t = byName.get(table)!;
  const first = (cols: { name?: string }[]) => snake(cols[0]?.name ?? "") === "tenant_id";
  return (
    t.indexes.some((i) => first(i.config.columns as { name?: string }[])) ||
    t.primaryKeys.some((pk) => first(pk.columns)) ||
    t.uniqueConstraints.some((u) => first(u.columns))
  );
}

const SITE_BUILDER_SEED_TABLES = [
  "media",
  "locations",
  "schedule_periods",
  "service_rules",
  "announcements",
  "posts",
  "pages",
];

describe("schema check: table classification (SDD §4.2)", () => {
  it("classifies every table of the schema, and nothing else", () => {
    expect(tables.map((t) => t.name).sort()).toEqual(Object.keys(TABLE_SCOPES).sort());
  });

  it("every tenant table has a non-null, indexed tenant_id", () => {
    const tenantTables = tablesWithScope("tenant");
    expect(tenantTables.length).toBeGreaterThan(40);
    for (const name of tenantTables) {
      const tenantId = column(name, "tenant_id");
      expect(tenantId, `${name}.tenant_id`).toBeDefined();
      expect(tenantId!.notNull, `${name}.tenant_id not null`).toBe(true);
      expect(tenantId!.getSQLType(), `${name}.tenant_id type`).toBe("uuid");
      expect(tenantIdIsIndexed(name), `${name}: index on tenant_id`).toBe(true);
    }
  });

  it("catalog tables have a nullable tenant_id (platform rows + tenant rows)", () => {
    for (const name of tablesWithScope("catalog")) {
      const tenantId = column(name, "tenant_id");
      expect(tenantId, name).toBeDefined();
      expect(tenantId!.notNull, name).toBe(false);
    }
  });

  it("platform tables never own rows by tenant (tenant_id, if any, is an optional reference)", () => {
    for (const name of tablesWithScope("platform")) {
      const tenantId = column(name, "tenant_id");
      if (tenantId !== undefined) expect(tenantId.notNull, name).toBe(false);
    }
  });

  it("HR delegation tables are tenant tables", () => {
    for (const name of HR_TABLES) expect(TABLE_SCOPES[name]).toBe("tenant");
  });

  it("enables row-level security on every table (Supabase: all public tables)", () => {
    for (const t of tables) expect(t.enableRLS, t.name).toBe(true);
  });

  it("tenant → tenant foreign keys include tenant_id (no cross-tenant references)", () => {
    let composite = 0;
    for (const t of tables) {
      for (const fk of t.foreignKeys) {
        const ref = fk.reference();
        const target = getTableConfig(ref.foreignTable).name;
        expect(byName.has(target), `${t.name} → ${target}`).toBe(true);
        const local = ref.columns.map((c) => snake(c.name));
        const childIsTenant = TABLE_SCOPES[t.name as keyof typeof TABLE_SCOPES] === "tenant";
        const parentIsTenant = TABLE_SCOPES[target as keyof typeof TABLE_SCOPES] === "tenant";
        if (childIsTenant && parentIsTenant) {
          expect(local[0], `${t.name} → ${target} (${local.join(", ")})`).toBe("tenant_id");
          composite++;
        }
      }
    }
    expect(composite).toBeGreaterThan(60);
  });
});

describe("schema check: shared tables in their final shape (ADR-16)", () => {
  const has = (table: string, cols: string[]) => {
    for (const c of cols) expect(column(table, c), `${table}.${c}`).toBeDefined();
  };

  it("people carries the workspace fields, login link, public flag, contact visibility and skills", () => {
    has("people", [
      "user_id",
      "is_public",
      "contact_visibility",
      "skills",
      "staff_group",
      "is_minor",
      "guardian_email",
      "active",
    ]);
  });

  it("events carries calendar_id and visibility", () => {
    has("events", ["calendar_id", "visibility", "status", "rrule", "parent_event_id"]);
    expect(column("events", "calendar_id")!.notNull).toBe(true);
  });

  it("calendars, teams, team_members and team_positions exist", () => {
    has("calendars", ["kind", "owner_person_id", "team_id", "default_visibility", "editors"]);
    has("teams", ["kind", "calendar_id"]);
    has("team_members", ["team_id", "person_id", "is_leader", "position_ids"]);
    has("team_positions", ["team_id", "min_count", "max_count"]);
  });
});

describe("schema check: Hungarian text (L-03, L-09)", () => {
  it("sorts every name/title column with the hu-HU-x-icu collation", () => {
    const sortColumns = ["name", "title", "family_name", "given_name"];
    let checked = 0;
    for (const t of tables) {
      for (const c of t.columns.filter((col) => sortColumns.includes(snake(col.name)))) {
        expect(c.getSQLType(), `${t.name}.${c.name}`).toBe(`text COLLATE "${HU_COLLATION}"`);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("has generated search vectors on posts and arrangements (SDD §8.2, music module)", () => {
    for (const [table, name] of [
      ["posts", "search"],
      ["arrangements", "search_vector"],
    ] as const) {
      const search = column(table, name)!;
      expect(search.getSQLType()).toBe("tsvector");
      expect(search.generated?.type).toBe("always");
    }
  });

  it("stores special-category content only in *_enc bytea columns (§8.3, §25.1)", () => {
    const encrypted = {
      pastoral_requests: ["data_enc", "notes_enc"],
      hr_tickets: ["subject_enc", "data_enc", "handover_enc"],
      hr_ticket_messages: ["body_enc"],
      hr_approvals: ["comment_enc"],
    };
    for (const [table, cols] of Object.entries(encrypted)) {
      for (const c of cols) expect(column(table, c)?.getSQLType(), `${table}.${c}`).toBe("bytea");
      for (const plain of ["data", "notes", "subject", "body", "comment", "handover"]) {
        expect(column(table, plain), `${table}.${plain} must not exist`).toBeUndefined();
      }
    }
  });
});

describe("migrations", () => {
  const journal = readJournal();

  it("are versioned, in order, and every one has a down migration", () => {
    expect(journal.map((e) => e.tag)).toEqual([
      "0000_extensions",
      "0001_schema",
      "0002_constraints",
      "0003_rls",
      "0004_tenant_claim",
      "0005_music_functions",
      "0006_music_schema",
      "0007_music_rls",
      "0008_music_songs",
      "0009_music_files",
      "0010_music_sheet",
      "0011_music_events",
      "0012_music_setlists",
      "0013_music_stats",
      "0014_events_tenant_default",
      "0015_music_areas",
      "0016_music_images_announcements",
      "0017_music_projection",
      "0018_music_live",
      "0019_music_scripture",
      "0020_music_hymnal_refs",
      "0021_music_courses",
      "0022_music_notifications",
      "0023_music_rights_batch",
      "0024_revoke_definer_exec",
      "0025_platform_role",
      "0026_platform_role_narrow",
      "0027_site_builder",
      "0028_site_media",
      "0029_site_build_public",
      "0030_platform_tenant_billing",
      "0031_plan_munkater",
      "0032_platform_operators",
      "0033_site_content_be",
      "0034_members_own_memberships",
      "0035_security_core",
      "0036_platform_orgs_prefs",
      "0037_hr_diocesan_branch",
      "0038_docs_board",
      "0039_job_markers",
      "0040_outbox",
      "0041_song_usages",
      "0042_event_invites",
      "0043_attachments",
    ]);
    for (const e of journal) {
      expect(existsSync(`${MIGRATIONS_FOLDER}/${e.tag}.sql`), e.tag).toBe(true);
      expect(readDownMigration(e.tag).length, `down/${e.tag}`).toBeGreaterThan(0);
    }
  });

  it("down of 0001 / 0006 / 0008 drops every table and enum of the schema", () => {
    const down = [
      readDownMigration("0043_attachments"),
      readDownMigration("0042_event_invites"),
      readDownMigration("0041_song_usages"),
      readDownMigration("0040_outbox"),
      readDownMigration("0039_job_markers"),
      readDownMigration("0037_hr_diocesan_branch"),
      readDownMigration("0038_docs_board"),
      readDownMigration("0035_security_core"),
      readDownMigration("0033_site_content_be"),
      readDownMigration("0032_platform_operators"),
      readDownMigration("0029_site_build_public"),
      readDownMigration("0027_site_builder"),
      readDownMigration("0008_music_songs"),
      readDownMigration("0006_music_schema"),
      readDownMigration("0012_music_setlists"),
      readDownMigration("0015_music_areas"),
      readDownMigration("0022_music_notifications"),
      readDownMigration("0019_music_scripture"),
      readDownMigration("0018_music_live"),
      readDownMigration("0017_music_projection"),
      readDownMigration("0016_music_images_announcements"),
      readDownMigration("0001_schema"),
    ]
      .flat()
      .join("\n");
    for (const t of tables) expect(down, t.name).toContain(`DROP TABLE IF EXISTS "${t.name}"`);
    for (const e of enums) expect(down, e.enumName).toContain(`"public"."${e.enumName}"`);
  });

  it("install unaccent and btree_gist and check the Hungarian collation and search config", () => {
    const sql = readFileSync(`${MIGRATIONS_FOLDER}/0000_extensions.sql`, "utf8");
    expect(sql).toContain("CREATE EXTENSION IF NOT EXISTS unaccent");
    expect(sql).toContain("CREATE EXTENSION IF NOT EXISTS btree_gist");
    expect(sql).toContain("hu-HU-x-icu");
    expect(sql).toContain("'hungarian'");
  });

  it("create the booking exclusion constraint and the auth.users link", () => {
    const sql = readFileSync(`${MIGRATIONS_FOLDER}/0002_constraints.sql`, "utf8");
    expect(sql).toMatch(/EXCLUDE USING gist \("room_id" WITH =, "blocked_period" WITH &&\)/);
    expect(sql).toContain(`REFERENCES "auth"."users"("id") ON DELETE CASCADE`);
  });

  describe("RLS policies (D-03; the live catalog is checked by isolation.db.test.ts)", () => {
    const all = journal
      .map((e) => readFileSync(`${MIGRATIONS_FOLDER}/${e.tag}.sql`, "utf8"))
      .join("\n");
    const down = [
      readDownMigration("0043_attachments"),
      readDownMigration("0042_event_invites"),
      readDownMigration("0041_song_usages"),
      readDownMigration("0040_outbox"),
      readDownMigration("0039_job_markers"),
      readDownMigration("0037_hr_diocesan_branch"),
      readDownMigration("0038_docs_board"),
      readDownMigration("0035_security_core"),
      readDownMigration("0033_site_content_be"),
      readDownMigration("0032_platform_operators"),
      readDownMigration("0029_site_build_public"),
      readDownMigration("0027_site_builder"),
      readDownMigration("0022_music_notifications"),
      readDownMigration("0019_music_scripture"),
      readDownMigration("0018_music_live"),
      readDownMigration("0017_music_projection"),
      readDownMigration("0016_music_images_announcements"),
      readDownMigration("0015_music_areas"),
      readDownMigration("0012_music_setlists"),
      readDownMigration("0008_music_songs"),
      readDownMigration("0007_music_rls"),
      readDownMigration("0003_rls"),
    ]
      .flat()
      .join("\n");
    const tenantExpr = "tenant_id = (SELECT app.current_tenant_id())";
    /** Music tables are granted to churchy_music too (0007_music_rls); no other table is. */
    const roles = (t: string) =>
      (MUSIC_TABLES as readonly string[]).includes(t)
        ? "churchy_app, churchy_music"
        : "churchy_app";

    it("every tenant and catalog table gets the tenant_isolation policy and a grant", () => {
      for (const t of [...tablesWithScope("tenant"), ...tablesWithScope("catalog")]) {
        expect(all, t).toContain(
          `CREATE POLICY "tenant_isolation" ON "${t}" AS PERMISSIVE FOR ALL TO ${roles(t)}\n` +
            `  USING (${tenantExpr})\n  WITH CHECK (${tenantExpr});`,
        );
        expect(all, t).toContain(`GRANT ${appGrant(t)} ON TABLE "${t}" TO ${roles(t)};`);
        expect(down, t).toContain(`DROP POLICY IF EXISTS "tenant_isolation" ON "${t}";`);
      }
      for (const t of tablesWithScope("catalog")) {
        expect(all, t).toContain(`CREATE POLICY "catalog_read" ON "${t}"`);
      }
    });

    it("forces RLS on every table", () => {
      for (const t of tables) {
        expect(all, t.name).toContain(`ALTER TABLE "${t.name}" FORCE ROW LEVEL SECURITY;`);
        expect(down, t.name).toContain(`ALTER TABLE "${t.name}" NO FORCE ROW LEVEL SECURITY;`);
      }
    });

    it("grants churchy_music the music tables only", () => {
      const granted = [...all.matchAll(/ON TABLE "(\w+)" TO [^;]*churchy_music;/g)].map(
        (m) => m[1],
      );
      expect(granted.sort()).toEqual([...MUSIC_TABLES].sort());
      expect(all).toMatch(/CREATE ROLE churchy_music NOLOGIN NOSUPERUSER[^;]* NOBYPASSRLS;/);
    });

    it("never grants a platform table to the app role", () => {
      for (const t of tablesWithScope("platform")) {
        expect(all, t).not.toMatch(new RegExp(`ON TABLE "${t}" TO churchy_app`));
        // Only the platform role (0025_platform_role) has policies on platform tables.
        for (const m of all.matchAll(new RegExp(`CREATE POLICY [^\\n]* ON "${t}" [^;]*;`, "g"))) {
          expect(m[0], t).toMatch(/TO churchy_platform\b/);
        }
      }
    });

    it("0025 grants the platform role exactly PLATFORM_ROLE_ACCESS and nothing to tenant data", () => {
      const sql = readFileSync(`${MIGRATIONS_FOLDER}/0025_platform_role.sql`, "utf8").replace(
        /--[^\n]*/g,
        "",
      );
      expect(sql).toMatch(
        /CREATE ROLE churchy_platform NOLOGIN NOSUPERUSER[^;]* NOINHERIT[^;]* NOBYPASSRLS;/,
      );
      expect(sql).not.toMatch(/SECURITY DEFINER/i);
      expect(sql).not.toMatch(/GRANT (ALL|UPDATE|DELETE|TRUNCATE)/i);
      const grants = [
        ...sql.matchAll(
          /GRANT (SELECT|INSERT)(?: \(([^)]*)\))? ON TABLE "(\w+)" TO churchy_platform;/g,
        ),
      ];
      // 0027_site_builder adds the site_drafts table and the fresh-tenant seeding inserts (tested below).
      // 0030_platform_tenant_billing adds the declared-context writes and billing access (tested below).
      const later = [
        "site_drafts",
        "site_build_quota",
        "billing_accounts",
        "subscriptions",
        "invoices",
        // 0036_platform_orgs_prefs adds the organization/preference access (tested below).
        "org_links",
        "org_delegations",
        "notification_prefs",
        "workday_calendar", // 0037: read by the absences repository
        ...SITE_BUILDER_SEED_TABLES,
      ];
      const writtenLater = ["organizations", "org_memberships", "deals"]; // INSERT: 0036
      const declared = Object.entries(PLATFORM_ROLE_ACCESS)
        .filter(([t]) => !later.includes(t) && t !== "platform_operators") // 0032 (below)
        .flatMap(([t, a]) => [
          ...(a.select === true ? [`SELECT ${t}`] : []),
          // 0032 adds the column SELECT on memberships (tested below)
          ...(Array.isArray(a.select) && t !== "memberships"
            ? [`SELECT(${a.select.join(",")}) ${t}`]
            : []),
          ...(a.insert && !writtenLater.includes(t) ? [`INSERT ${t}`] : []),
        ]);
      const actual = grants.map((m) =>
        m[2] ? `${m[1]}(${m[2].replace(/[" ]/g, "")}) ${m[3]}` : `${m[1]} ${m[3]}`,
      );
      // 0026_platform_role_narrow takes billing_accounts and subscriptions away again.
      const narrow = readFileSync(`${MIGRATIONS_FOLDER}/0026_platform_role_narrow.sql`, "utf8");
      expect(narrow).toContain(
        'REVOKE ALL ON TABLE "subscriptions", "billing_accounts" FROM churchy_platform;',
      );
      const remaining = actual.filter((g) => !/ (subscriptions|billing_accounts)$/.test(g));
      expect(remaining.sort()).toEqual(declared.sort());
    });

    it("0030 gives the platform role declared-context writes on tenants and billing, nothing else", () => {
      const sql = readFileSync(
        `${MIGRATIONS_FOLDER}/0030_platform_tenant_billing.sql`,
        "utf8",
      ).replace(/--[^\n]*/g, "");
      expect(sql).not.toMatch(/SECURITY DEFINER/i);
      expect(sql).not.toMatch(/GRANT (ALL|DELETE|TRUNCATE|REFERENCES|TRIGGER)/i);
      expect(sql).not.toMatch(/churchy_app|churchy_music|anon|authenticated|PUBLIC/);
      expect(sql).not.toContain("barion_token_ref");
      const grants = [
        ...sql.matchAll(
          /GRANT (SELECT|INSERT|UPDATE)(?: \(([^)]*)\))? ON TABLE "(\w+)" TO churchy_platform;/g,
        ),
      ].map((m) => `${m[1]}${m[2] ? `(${m[2].replace(/[" ]/g, "")})` : ""} ${m[3]}`);
      const cols = (list: readonly string[] | true | undefined) =>
        Array.isArray(list) ? `(${[...list].join(",")})` : "";
      const declared = ["tenants", "billing_accounts", "subscriptions", "invoices"].flatMap((t) => {
        const a = PLATFORM_ROLE_ACCESS[t as keyof typeof PLATFORM_ROLE_ACCESS];
        // 0030 adds column-level INSERT/UPDATE and the whole-table or column SELECT of the billing tables
        return [
          ...(t !== "tenants" && a?.select ? [`SELECT${cols(a.select)} ${t}`] : []),
          ...(t !== "tenants" && Array.isArray(a?.insert) ? [`INSERT${cols(a?.insert)} ${t}`] : []),
          ...(Array.isArray(a?.update) ? [`UPDATE${cols(a?.update)} ${t}`] : []),
        ];
      });
      const normalize = (g: string) =>
        g.replace(/\(([^)]*)\)/, (_, c: string) => `(${c.split(",").sort().join(",")})`);
      expect(grants.map(normalize).sort()).toEqual(declared.map(normalize).sort());
      // every write policy is keyed on the declared context, never `true`
      for (const m of sql.matchAll(
        /CREATE POLICY "platform_(?:insert|update)" ON "(\w+)"[^;]*;/g,
      )) {
        expect(m[0], String(m[1])).toMatch(/current_tenant_id|app\.org_id|billing_accounts/);
        expect(m[0], String(m[1])).not.toMatch(/(USING|WITH CHECK) \(true\)/);
      }
    });

    it("0036 gives the platform role organization, link and preference access in the declared context, nothing else", () => {
      const sql = readFileSync(`${MIGRATIONS_FOLDER}/0036_platform_orgs_prefs.sql`, "utf8").replace(
        /--[^\n]*/g,
        "",
      );
      expect(sql).not.toMatch(/SECURITY DEFINER/i);
      expect(sql).not.toMatch(/GRANT (ALL|DELETE|TRUNCATE|REFERENCES|TRIGGER)/i);
      expect(sql).not.toMatch(/churchy_app|churchy_music|anon|authenticated|PUBLIC/);
      const sorted = (list: string) => list.replace(/[" ]/g, "").split(",").sort().join(",");
      const grants = [
        ...sql.matchAll(
          /GRANT (SELECT|INSERT|UPDATE)(?: \(([^)]*)\))? ON TABLE "(\w+)" TO churchy_platform;/g,
        ),
      ].map((m) => `${m[1]}${m[2] ? `(${sorted(m[2])})` : ""} ${m[3]}`);
      const cols = (list: readonly string[] | true | undefined) =>
        Array.isArray(list) ? `(${[...list].sort().join(",")})` : "";
      const declared = [
        "organizations",
        "org_memberships",
        "deals",
        "org_links",
        "org_delegations",
        "notification_prefs",
      ].flatMap((t) => {
        const a = PLATFORM_ROLE_ACCESS[t as keyof typeof PLATFORM_ROLE_ACCESS];
        return [
          // organizations, org_memberships and deals were already readable (0025)
          ...(a?.select && !["organizations", "org_memberships", "deals"].includes(t)
            ? [`SELECT ${t}`]
            : []),
          ...(Array.isArray(a?.insert) ? [`INSERT${cols(a?.insert)} ${t}`] : []),
          ...(Array.isArray(a?.update) ? [`UPDATE${cols(a?.update)} ${t}`] : []),
        ];
      });
      expect(grants.sort()).toEqual(declared.sort());
      // a write policy is keyed on the declared context, or admits the platform ctx only
      // (no tenant and no organization declared); never `true`
      for (const m of sql.matchAll(
        /CREATE POLICY "platform_(?:insert|update)" ON "(\w+)"[^;]*;/g,
      )) {
        expect(m[0], String(m[1])).toMatch(/current_tenant_id|app\.org_id/);
        expect(m[0], String(m[1])).not.toMatch(/(USING|WITH CHECK) \(true\)/);
      }
    });

    it("0032 gives the platform role read of platform_operators and of active memberships, nothing to the app role", () => {
      const sql = readFileSync(`${MIGRATIONS_FOLDER}/0032_platform_operators.sql`, "utf8").replace(
        /--[^\n]*/g,
        "",
      );
      expect(sql).not.toMatch(/churchy_app|churchy_music/);
      expect(sql).not.toMatch(/GRANT (ALL|INSERT|UPDATE|DELETE|TRUNCATE)/i);
      const grants = [
        ...sql.matchAll(/GRANT SELECT(?: \(([^)]*)\))? ON TABLE "(\w+)" TO churchy_platform;/g),
      ].map(
        (m) => `${m[2]}${m[1] ? `(${m[1].replace(/[" ]/g, "").split(",").sort().join(",")})` : ""}`,
      );
      expect(grants.sort()).toEqual([
        // 0034 adds `created_at` / `invited_at` (tested below)
        `memberships(${[...(PLATFORM_ROLE_ACCESS.memberships?.select as string[])]
          .filter((c) => c !== "created_at" && c !== "invited_at")
          .sort()
          .join(",")})`,
        "platform_operators",
      ]);
      // the trigger only exists where auth.users does
      expect(sql).toMatch(/IF to_regclass\('auth\.users'\) IS NOT NULL/);
    });

    it("0027 gives the platform role site_drafts and fresh-tenant INSERTs, nothing else", () => {
      const sql = readFileSync(`${MIGRATIONS_FOLDER}/0027_site_builder.sql`, "utf8").replace(
        /--[^\n]*/g,
        "",
      );
      expect(sql).not.toMatch(/SECURITY DEFINER/i);
      expect(sql).not.toMatch(/GRANT (ALL|TRUNCATE|REFERENCES|TRIGGER)/i);
      const grants = [
        ...sql.matchAll(/GRANT ([A-Z, ]+) ON TABLE "(\w+)" TO churchy_platform;/g),
      ].map((m) => `${m[1]!.replace(/ /g, "")} ${m[2]}`);
      expect(grants.sort()).toEqual(
        [
          "SELECT,INSERT,UPDATE,DELETE site_drafts",
          ...SITE_BUILDER_SEED_TABLES.map((t) => `INSERT ${t}`),
        ].sort(),
      );
      expect(PLATFORM_ROLE_ACCESS.site_drafts).toEqual({
        select: true,
        insert: true,
        update: true,
        delete: true,
      });
      for (const t of SITE_BUILDER_SEED_TABLES) {
        expect(PLATFORM_ROLE_ACCESS[t as keyof typeof PLATFORM_ROLE_ACCESS], t).toEqual({
          insert: true,
        });
        // fresh tenants only
        expect(sql, t).toMatch(
          new RegExp(
            `CREATE POLICY "platform_insert" ON "${t}"[^;]*launched_at IS NULL AND t.created_at >= now\\(\\) - interval '10 minutes'`,
          ),
        );
      }
    });

    it("creates the app role without BYPASSRLS and revokes the Supabase PostgREST grants", () => {
      expect(all).toMatch(/CREATE ROLE churchy_app NOLOGIN NOSUPERUSER[^;]* NOBYPASSRLS;/);
      expect(all).toContain("REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I");
      expect(all).toContain("ARRAY['anon', 'authenticated']");
      const code = all.replace(/--[^\n]*/g, ""); // SQL without comments
      expect(code).not.toMatch(/(?<!NO)BYPASSRLS/);
      expect(code).not.toMatch(/(?<!NO)SUPERUSER/);
    });

    it("HR tables get the same tenant policy (the D-84 org branch is a separate policy)", () => {
      for (const t of HR_TABLES)
        expect(all, t).toContain(`CREATE POLICY "tenant_isolation" ON "${t}"`);
    });
  });

  it("splitStatements drops comment-only chunks", () => {
    expect(splitStatements("-- a\nSELECT 1;\n--> statement-breakpoint\n-- only\n")).toEqual([
      "-- a\nSELECT 1;",
    ]);
  });
});
