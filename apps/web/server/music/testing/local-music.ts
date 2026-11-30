import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { DemoPersonaKey } from "@/lib/demo/personas";
import {
  demoDirectory,
  demoIdentity,
  dropLocalMusicSession,
  localMusicFetch,
  localMusicUserId,
  queryLocalMusic,
} from "@/server/data-adapters";
import { runWithMusicClient } from "@/server/music/db";
import { MUSIC_DB_ROLE, tenantStorageFetch } from "@/server/music/supabase";
import { actorFromIdentity, resetActorResolver, setActorResolver } from "@/server/session";

/**
 * Test fixture for the music models (SDD ADR-20): the second adapter at the music client seam.
 *
 * The models run unchanged against the in-process Postgres of local mode (PGlite with the real
 * migrations, RLS, RPCs and the D-91 demo seed), answered through the same PostgREST stand-in that
 * demo mode and e2e use. No query is mocked: a test exercises the model through its real interface
 * and checks what the database did.
 *
 * Each `openLocalMusic()` gets a private copy of the default demo church (fresh tenant id), so
 * tests never see each other's writes. The PGlite instance itself is shared by the test file
 * (it takes a few seconds to start): put `openLocalMusic()` in `beforeAll`/`beforeEach` and call
 * `close()` after.
 *
 * Test files that use it run in Node (`// @vitest-environment node`) and mock `server-only`.
 */
export interface LocalMusic {
  /** The church of the copy (the demo directory's default church, readable fixture id). */
  readonly tenantId: string;
  /**
   * Runs `fn` as a demo persona of that church: `getActor()` returns the persona's real actor and
   * the music models use this copy's database with the persona's tenant token claims.
   */
  as<T>(persona: DemoPersonaKey, fn: () => Promise<T>): Promise<T>;
  /** The music profile id of a persona (as `created_by` etc. store it). */
  profileId(persona: DemoPersonaKey): string;
  /**
   * Reads rows of this copy as the database owner (bypassing RLS), to check what a model wrote.
   * `$tenant` in the query is replaced by a parameter holding the copy's tenant id.
   */
  rows<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Drops the copy. */
  close(): Promise<void>;
}

export async function openLocalMusic(): Promise<LocalMusic> {
  const sessionId = `test:${randomUUID()}`;
  const tenantId = demoDirectory().defaultTenantId;
  let dbTenantId: string | null = null;

  const userIdOf = (persona: DemoPersonaKey): string => {
    const identity = demoIdentity(null, persona, tenantId);
    if (identity === null || identity.kind !== "tenant") {
      throw new Error(`local music: persona ${persona} has no membership in ${tenantId}`);
    }
    return identity.userId;
  };

  const clientFor = async (userId: string): Promise<SupabaseClient> => {
    const local = await localMusicFetch(sessionId, { tenantId, userId }, MUSIC_DB_ROLE);
    dbTenantId = local.tenantId;
    return createClient("http://localhost/local-music", "local", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: tenantStorageFetch(local.tenantId, local.fetch) },
    });
  };

  // Starts the database and makes the copy now, so `rows()` works before the first `as()`.
  await clientFor(userIdOf("vezeto"));

  return {
    tenantId,
    async as(persona, fn) {
      const identity = demoIdentity(null, persona, tenantId);
      const client = await clientFor(userIdOf(persona));
      setActorResolver(() => actorFromIdentity(identity));
      try {
        return await runWithMusicClient(client, fn);
      } finally {
        resetActorResolver();
      }
    },
    profileId: (persona) => localMusicUserId(userIdOf(persona)),
    async rows<T>(sql: string, params: unknown[] = []) {
      return queryLocalMusic<T>(sql.replaceAll("$tenant", `$${params.length + 1}`), [
        ...params,
        dbTenantId,
      ]);
    },
    close: () => dropLocalMusicSession(sessionId),
  };
}
